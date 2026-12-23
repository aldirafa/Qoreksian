mod ai;
mod catalog;
mod documents;
mod engine;
mod error;
mod export;
mod hardware;
mod keep_awake;
mod llm;
mod models;
mod pages;
mod sheets;
mod store;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{Manager, State};

use crate::catalog::FileRole;
use crate::engine::{AcceleratorMode, Engine, EngineStatus};
use crate::error::{AppError, Result};
use crate::hardware::HardwareInfo;
use crate::keep_awake::KeepAwake;
use crate::llm::{ChatEvent, ChatRequest, ChatResult};
use crate::models::{ImportedFile, ModelEntry, ModelStore, TransferEvent};
use crate::pages::PageStore;
use crate::sheets::SheetRows;
use crate::store::JsonStore;

/// Saved rubrics, class tasks and class lists: one store each.
struct Rubrics(JsonStore);
struct Tasks(JsonStore);
struct Classes(JsonStore);

#[derive(Debug, Serialize)]
pub struct AppInfo {
    version: String,
    os: &'static str,
    arch: &'static str,
}

/// Basic build/platform info, shown on the home screen.
#[tauri::command]
fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

#[tauri::command]
async fn hardware_info() -> HardwareInfo {
    tauri::async_runtime::spawn_blocking(hardware::detect)
        .await
        .expect("hardware detection")
}

// ------------------------------------------------------------------- models

#[tauri::command]
fn models_list(store: State<'_, ModelStore>) -> Vec<ModelEntry> {
    store.list()
}

#[tauri::command]
fn models_dir(store: State<'_, ModelStore>) -> Result<String> {
    std::fs::create_dir_all(store.root())?;
    Ok(store.root().display().to_string())
}

#[tauri::command]
async fn model_download(
    id: String,
    on_event: Channel<TransferEvent>,
    store: State<'_, ModelStore>,
) -> Result<ModelEntry> {
    let spec = catalog::find(&id).ok_or(AppError::UnknownModel(id))?;
    store.download(spec, &on_event).await?;
    Ok(store.entry(spec))
}

#[tauri::command]
async fn model_import(
    paths: Vec<String>,
    on_event: Channel<TransferEvent>,
    app: tauri::AppHandle,
) -> Result<Vec<ImportedFile>> {
    let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<ModelStore>().import(&paths, &on_event)
    })
    .await
    .map_err(|e| AppError::Engine(e.to_string()))?
}

#[tauri::command]
fn transfer_cancel(store: State<'_, ModelStore>) {
    store.cancel();
}

#[tauri::command]
async fn model_delete(
    id: String,
    store: State<'_, ModelStore>,
    engine: State<'_, Engine>,
) -> Result<()> {
    let spec = catalog::find(&id).ok_or(AppError::UnknownModel(id))?;
    if engine.status().await.model_id.as_deref() == Some(spec.id) {
        engine.stop().await;
    }
    store.delete(spec)
}

// ------------------------------------------------------------------- engine

#[tauri::command]
async fn engine_start(
    id: String,
    mode: Option<AcceleratorMode>,
    store: State<'_, ModelStore>,
    engine: State<'_, Engine>,
) -> Result<EngineStatus> {
    let spec = catalog::find(&id).ok_or(AppError::UnknownModel(id))?;
    if !store.is_model_installed(spec) {
        return Err(AppError::Engine(format!(
            "model {} is not installed",
            spec.id
        )));
    }
    let model = store
        .path_of(spec, FileRole::Model)
        .expect("catalog has a model file");
    let mmproj = store.path_of(spec, FileRole::Mmproj);
    engine
        .start(spec, &model, mmproj.as_deref(), mode.unwrap_or_default())
        .await
}

#[tauri::command]
async fn engine_stop(engine: State<'_, Engine>) -> Result<EngineStatus> {
    engine.stop().await;
    Ok(engine.status().await)
}

#[tauri::command]
async fn engine_status(engine: State<'_, Engine>) -> Result<EngineStatus> {
    Ok(engine.status().await)
}

#[tauri::command]
fn engine_log(engine: State<'_, Engine>) -> Vec<String> {
    engine.log_tail(200)
}

#[tauri::command]
fn engine_available(engine: State<'_, Engine>) -> bool {
    engine.server_path().is_some()
}

// ---------------------------------------------------------------------- llm

#[derive(Default)]
struct ChatCancel(AtomicBool);

#[tauri::command]
async fn llm_chat(
    request: ChatRequest,
    on_event: Channel<ChatEvent>,
    engine: State<'_, Engine>,
    store: State<'_, ModelStore>,
    cancel: State<'_, ChatCancel>,
) -> Result<ChatResult> {
    let conn = engine.connection().await?;
    cancel.0.store(false, Ordering::SeqCst);
    let result = llm::chat(conn, request, &cancel.0, &on_event).await;
    let suspicious = match &result {
        Ok(r) => llm::looks_garbled(&r.content),
        Err(AppError::Generation(_)) => true,
        Err(_) => false,
    };
    if suspicious && let Some(mode) = engine.mark_gpu_broken().await {
        return Err(recover_from_gpu_fault(mode, &engine, &store).await);
    }
    result
}

/// After the GPU gave garbled answers: in Auto mode, reload the model on the CPU (the
/// GPU is now remembered as faulty). The answer itself is discarded either way.
async fn recover_from_gpu_fault(
    mode: AcceleratorMode,
    engine: &Engine,
    store: &ModelStore,
) -> AppError {
    let spec = engine
        .status()
        .await
        .model_id
        .and_then(|id| catalog::find(&id));
    let (AcceleratorMode::Auto, Some(spec)) = (mode, spec) else {
        return AppError::GpuFaulty {
            switched_to_cpu: false,
        };
    };
    let Some(model) = store.path_of(spec, FileRole::Model) else {
        return AppError::GpuFaulty {
            switched_to_cpu: false,
        };
    };
    engine.stop().await;
    let restarted = engine
        .start(
            spec,
            &model,
            store.path_of(spec, FileRole::Mmproj).as_deref(),
            mode,
        )
        .await
        .is_ok_and(|s| s.state == engine::EngineState::Ready && !s.on_gpu);
    AppError::GpuFaulty {
        switched_to_cpu: restarted,
    }
}

#[tauri::command]
fn llm_cancel(cancel: State<'_, ChatCancel>) {
    cancel.0.store(true, Ordering::SeqCst);
}

// ---------------------------------------------------------------- documents

/// Text of a rubric file (Word, Excel, PDF or plain text).
#[tauri::command]
async fn document_text(path: String) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || documents::read_text(std::path::Path::new(&path)))
        .await
        .map_err(|e| AppError::Engine(e.to_string()))?
}

#[tauri::command]
fn rubrics_list(store: State<'_, Rubrics>) -> Vec<serde_json::Value> {
    store.0.list()
}

#[tauri::command]
fn rubric_save(rubric: serde_json::Value, store: State<'_, Rubrics>) -> Result<serde_json::Value> {
    store.0.save(rubric)
}

#[tauri::command]
fn rubric_delete(id: String, store: State<'_, Rubrics>) -> Result<()> {
    store.0.delete(&id)
}

#[tauri::command]
fn tasks_list(store: State<'_, Tasks>) -> Vec<serde_json::Value> {
    store.0.list()
}

#[tauri::command]
fn task_save(task: serde_json::Value, store: State<'_, Tasks>) -> Result<serde_json::Value> {
    store.0.save(task)
}

#[tauri::command]
fn task_delete(id: String, store: State<'_, Tasks>, pages: State<'_, PageStore>) -> Result<()> {
    store.0.delete(&id)?;
    pages.delete_task(&id)
}

// ------------------------------------------------------------ answer pages

fn header(request: &tauri::ipc::Request<'_>, name: &str) -> Result<String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(|v| {
            percent_encoding::percent_decode_str(v)
                .decode_utf8_lossy()
                .into_owned()
        })
        .ok_or_else(|| AppError::InvalidFile(format!("missing {name}")))
}

/// Saves one page (a JPEG) of a student's handwritten answer.
#[tauri::command]
fn page_save(request: tauri::ipc::Request<'_>, pages: State<'_, PageStore>) -> Result<()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::InvalidFile("expected JPEG bytes".into()));
    };
    pages.save(
        &header(&request, "x-task")?,
        &header(&request, "x-page")?,
        bytes,
    )
}

#[tauri::command]
fn page_load(
    task_id: String,
    page_id: String,
    pages: State<'_, PageStore>,
) -> Result<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(pages.load(&task_id, &page_id)?))
}

/// Removes the pages of a task that no student uses any more.
#[tauri::command]
fn pages_prune(task_id: String, keep: Vec<String>, pages: State<'_, PageStore>) -> Result<usize> {
    pages.prune(&task_id, &keep)
}

/// Bytes of a photo or PDF the teacher picked.
#[tauri::command]
async fn picked_file(path: String) -> Result<tauri::ipc::Response> {
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        pages::read_picked(std::path::Path::new(&path))
    })
    .await
    .map_err(|e| AppError::Engine(e.to_string()))??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn classes_list(store: State<'_, Classes>) -> Vec<serde_json::Value> {
    store.0.list()
}

#[tauri::command]
fn class_save(class: serde_json::Value, store: State<'_, Classes>) -> Result<serde_json::Value> {
    store.0.save(class)
}

#[tauri::command]
fn class_delete(id: String, store: State<'_, Classes>) -> Result<()> {
    store.0.delete(&id)
}

/// Cells of every row of a spreadsheet or CSV file of students' answers.
#[tauri::command]
async fn sheet_rows(path: String) -> Result<Vec<SheetRows>> {
    tauri::async_runtime::spawn_blocking(move || sheets::read_rows(std::path::Path::new(&path)))
        .await
        .map_err(|e| AppError::Engine(e.to_string()))?
}

/// Keeps the laptop awake while a class is graded. Returns whether it worked.
#[tauri::command]
fn keep_awake(on: bool, state: State<'_, KeepAwake>) -> bool {
    state.set(on)
}

#[tauri::command]
async fn export_xlsx(path: String, sheets: Vec<export::Sheet>) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        export::write_xlsx(std::path::Path::new(&path), &sheets)
    })
    .await
    .map_err(|e| AppError::Engine(e.to_string()))?
}

/// The PDF comes as raw bytes (not JSON numbers); the path in a percent-encoded header.
#[tauri::command]
fn save_pdf(request: tauri::ipc::Request<'_>) -> Result<()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::InvalidFile("expected PDF bytes".into()));
    };
    let path = header(&request, "x-path")?;
    export::write_pdf(std::path::Path::new(&path), bytes)
}

// ---------------------------------------------------------------------- app

/// Where to look for llama-server: an explicit override, the bundled copy, then the
/// copy fetched into src-tauri/llama for development.
fn llama_dirs(app: &tauri::App) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(dir) = std::env::var_os("QOREKSIAN_LLAMA_DIR") {
        dirs.push(PathBuf::from(dir));
    }
    if let Ok(res) = app.path().resource_dir() {
        dirs.push(res.join("llama"));
    }
    if cfg!(debug_assertions) {
        dirs.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("llama"));
    }
    dirs
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data)?;
            app.manage(ModelStore::new(data.join("models")));
            app.manage(Engine::new(
                llama_dirs(app),
                data.join("llama-server.pid"),
                data.join("gpu-checks.json"),
            ));
            app.manage(ChatCancel::default());
            app.manage(Rubrics(JsonStore::new(data.join("rubrics"))));
            app.manage(Tasks(JsonStore::new(data.join("tasks"))));
            app.manage(Classes(JsonStore::new(data.join("classes"))));
            app.manage(PageStore::new(data.join("pages")));
            app.manage(KeepAwake::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            hardware_info,
            models_list,
            models_dir,
            model_download,
            model_import,
            model_delete,
            transfer_cancel,
            engine_start,
            engine_stop,
            engine_status,
            engine_log,
            engine_available,
            llm_chat,
            llm_cancel,
            document_text,
            rubrics_list,
            rubric_save,
            rubric_delete,
            tasks_list,
            task_save,
            task_delete,
            classes_list,
            class_save,
            class_delete,
            sheet_rows,
            keep_awake,
            export_xlsx,
            save_pdf,
            page_save,
            page_load,
            pages_prune,
            picked_file,
            ai::ai_key_status,
            ai::ai_key_save,
            ai::ai_key_delete,
            ai::ai_send,
            ai::ai_cancel,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Qoreksian")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<Engine>().kill_now();
                app.state::<KeepAwake>().set(false);
            }
        });
}

/// End-to-end check against real model files and a real llama-server. Slow, so ignored
/// by default. Run with:
///   QOREKSIAN_TEST_MODELS=<folder with the Ringan .gguf files> \
///   QOREKSIAN_LLAMA_DIR=<folder with llama-server> cargo test -- --ignored e2e
#[cfg(test)]
mod e2e {
    use super::*;
    use crate::catalog::Tier;
    use crate::engine::{EngineState, GpuCheck};

    #[tokio::test(flavor = "multi_thread")]
    #[ignore]
    async fn import_start_and_grade() {
        let (Some(models), Some(llama)) = (
            std::env::var_os("QOREKSIAN_TEST_MODELS"),
            std::env::var_os("QOREKSIAN_LLAMA_DIR"),
        ) else {
            panic!("set QOREKSIAN_TEST_MODELS and QOREKSIAN_LLAMA_DIR");
        };
        let data = tempfile::tempdir().unwrap();
        let store = ModelStore::new(data.path().join("models"));
        let progress = Channel::new(|_| Ok(()));

        // Import from a "USB stick" folder: matched by size, verified by SHA-256.
        let imported = store.import(&[PathBuf::from(models)], &progress).unwrap();
        assert_eq!(imported.len(), 2, "{imported:?}");
        let spec = catalog::CATALOG
            .iter()
            .find(|m| m.tier == Tier::Ringan)
            .unwrap();
        assert!(store.is_model_installed(spec));

        let engine = Engine::new(
            vec![PathBuf::from(llama)],
            data.path().join("server.pid"),
            data.path().join("gpu-checks.json"),
        );
        // CPU mode exercises the --device none flags on any machine.
        let status = engine
            .start(
                spec,
                &store.path_of(spec, FileRole::Model).unwrap(),
                store.path_of(spec, FileRole::Mmproj).as_deref(),
                AcceleratorMode::Cpu,
            )
            .await
            .unwrap();
        assert_eq!(
            status.state,
            EngineState::Ready,
            "{status:?}\n{:?}",
            engine.log_tail(30)
        );
        assert!(!status.on_gpu);
        assert!(status.memory_bytes.unwrap() >= spec.total_size());
        // The model must pass the GPU correctness check when it computes correctly.
        assert!(engine.gpu_check().await, "{:?}", engine.log_tail(3));

        let req: ChatRequest = serde_json::from_value(serde_json::json!({
            "messages": [{"role": "user", "content": "Siswa menjawab: 'Ibu kota Indonesia adalah Jakarta.' Apakah benar? Beri level 1-4."}],
            "jsonSchema": {
                "type": "object",
                "properties": {"level": {"type": "integer", "minimum": 1, "maximum": 4}, "alasan": {"type": "string", "maxLength": 300}},
                "required": ["level", "alasan"]
            },
            "maxTokens": 400
        }))
        .unwrap();
        let cancel = AtomicBool::new(false);
        let result = llm::chat(
            engine.connection().await.unwrap(),
            req,
            &cancel,
            &Channel::new(|_| Ok(())),
        )
        .await
        .unwrap();
        let v: serde_json::Value = serde_json::from_str(&result.content)
            .unwrap_or_else(|e| panic!("{e}: {:?} {}", result.finish_reason, result.content));
        assert!((1..=4).contains(&v["level"].as_i64().unwrap()), "{v}");
        assert!(result.timings.predicted_per_second.unwrap() > 0.0);
        eprintln!("graded in {} ms: {v}", result.wall_ms);

        engine.stop().await;
        assert_eq!(engine.status().await.state, EngineState::Stopped);

        // A GPU that gives garbled answers: Auto mode falls back to the CPU and remembers.
        let model = store.path_of(spec, FileRole::Model).unwrap();
        let mmproj = store.path_of(spec, FileRole::Mmproj);
        engine.fake_gpu(false).await;
        let status = engine
            .start(spec, &model, mmproj.as_deref(), AcceleratorMode::Auto)
            .await
            .unwrap();
        assert_eq!(status.state, EngineState::Ready, "{status:?}");
        assert!(!status.on_gpu);
        assert_eq!(status.gpu_check, Some(GpuCheck::FellBack));
        let saved = std::fs::read_to_string(data.path().join("gpu-checks.json")).unwrap();
        assert!(saved.contains("v3|Vulkan|Fake GPU|"), "{saved}");
        assert!(engine.connection().await.is_ok());
        engine.stop().await;

        let status = engine
            .start(spec, &model, mmproj.as_deref(), AcceleratorMode::Auto)
            .await
            .unwrap();
        assert_eq!(status.gpu_check, Some(GpuCheck::KnownBroken));
        assert!(!status.on_gpu);
        engine.stop().await;

        // Forcing the GPU keeps it, but says its answers are wrong.
        let status = engine
            .start(spec, &model, mmproj.as_deref(), AcceleratorMode::Gpu)
            .await
            .unwrap();
        assert_eq!(status.gpu_check, Some(GpuCheck::Failed));
        assert!(status.on_gpu);
        engine.stop().await;

        // A GPU that passes the startup check but garbles a real answer later: the
        // answer is discarded, the GPU remembered as faulty and Auto mode moves to the CPU.
        let _ = std::fs::remove_file(data.path().join("gpu-checks.json"));
        engine.fake_gpu(true).await;
        let status = engine
            .start(spec, &model, mmproj.as_deref(), AcceleratorMode::Auto)
            .await
            .unwrap();
        assert_eq!(status.gpu_check, Some(GpuCheck::Passed));
        assert!(status.on_gpu);
        let mode = engine.mark_gpu_broken().await.unwrap();
        let err = recover_from_gpu_fault(mode, &engine, &store).await;
        assert!(
            matches!(
                err,
                AppError::GpuFaulty {
                    switched_to_cpu: true
                }
            ),
            "{err:?}"
        );
        let status = engine.status().await;
        assert_eq!(status.state, EngineState::Ready);
        assert!(!status.on_gpu);
        assert_eq!(status.gpu_check, Some(GpuCheck::KnownBroken));
        engine.stop().await;
    }
}
