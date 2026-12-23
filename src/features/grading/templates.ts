/**
 * Ready-made rubrics for common kinds of essay questions, not tied to a subject. The
 * teacher starts from one and changes it to fit the question; nothing here is graded
 * as it stands without the teacher looking at it first.
 */
import { newId, type Rubric } from "./rubric";

export type TemplateId = "argument" | "analysis" | "explanation" | "response";

export const TEMPLATE_IDS: TemplateId[] = ["argument", "analysis", "explanation", "response"];

type Criterion = { name: string; description: string; levels: [string, string, string, string] };
type Template = { name: string; summary: string; criteria: Criterion[] };

/** Level names from the lowest; scores 1 to 4. */
const LEVEL_NAMES = {
  id: ["Kurang", "Cukup", "Baik", "Sangat baik"],
  en: ["Beginning", "Developing", "Proficient", "Excellent"],
} as const;

const ID: Record<TemplateId, Template> = {
  argument: {
    name: "Esai argumentatif",
    summary: "Siswa mengambil sikap dan membelanya dengan alasan dan bukti.",
    criteria: [
      {
        name: "Pendirian (tesis)",
        description: "Sikap atau pendapat utama siswa terhadap soal.",
        levels: [
          "Tidak ada pendirian yang jelas, atau tidak menjawab soal.",
          "Ada pendirian, tetapi samar atau berubah-ubah di sepanjang jawaban.",
          "Pendirian jelas dan menjawab soal.",
          "Pendirian jelas, tegas, dan dirumuskan dengan cermat sesuai soal.",
        ],
      },
      {
        name: "Alasan dan bukti",
        description: "Alasan yang mendukung pendirian, dan bukti atau contoh untuk tiap alasan.",
        levels: [
          "Tidak ada alasan, atau hanya opini tanpa dukungan.",
          "Ada 1 alasan, dengan bukti atau contoh yang lemah atau kurang relevan.",
          "Ada 2 alasan yang relevan, masing-masing dengan bukti atau contoh.",
          "Ada minimal 3 alasan yang kuat, masing-masing dengan bukti atau contoh yang relevan dan konkret.",
        ],
      },
      {
        name: "Pandangan lain (kontra-argumen)",
        description: "Menanggapi pendapat yang berbeda atau berlawanan.",
        levels: [
          "Tidak menyinggung pandangan lain.",
          "Menyebut pandangan lain tanpa menanggapinya.",
          "Menyebut pandangan lain dan menanggapinya secara singkat.",
          "Menyebut pandangan lain dan membantahnya dengan alasan atau bukti yang meyakinkan.",
        ],
      },
      {
        name: "Penalaran dan kesimpulan",
        description: "Alur dari pendirian ke alasan ke kesimpulan.",
        levels: [
          "Tidak runtut dan tidak ada kesimpulan.",
          "Ada lompatan penalaran; kesimpulan hanya mengulang pendirian.",
          "Runtut; kesimpulan mengikuti dari alasan yang diberikan.",
          "Runtut dan saling terkait; kesimpulan mengikuti dari alasan dan menambah makna atau implikasi.",
        ],
      },
    ],
  },
  analysis: {
    name: "Analisis (sebab-akibat, fenomena)",
    summary: "Siswa mengurai sebuah fenomena: penyebab, prosesnya, dan akibatnya.",
    criteria: [
      {
        name: "Identifikasi faktor",
        description: "Penyebab atau faktor yang berperan dalam fenomena.",
        levels: [
          "Tidak menyebut faktor, atau faktor yang disebut tidak relevan.",
          "Menyebut 1 faktor yang relevan.",
          "Menyebut 2 faktor yang relevan dan dijelaskan.",
          "Menyebut minimal 3 faktor yang relevan, dijelaskan, dan dibedakan perannya.",
        ],
      },
      {
        name: "Hubungan sebab-akibat",
        description: "Bagaimana faktor-faktor itu menghasilkan fenomena, langkah demi langkah.",
        levels: [
          "Tidak menjelaskan hubungan sebab-akibat.",
          "Menyebut hubungan sebab-akibat tanpa menjelaskan prosesnya.",
          "Menjelaskan prosesnya dengan cukup jelas, dengan sedikit celah logika.",
          "Menjelaskan prosesnya secara runtut dan lengkap tanpa celah logika.",
        ],
      },
      {
        name: "Bukti dan contoh",
        description: "Data, peristiwa nyata, atau contoh yang mendukung analisis.",
        levels: [
          "Tidak ada bukti atau contoh.",
          "Contoh umum atau rekaan, belum menunjuk peristiwa nyata.",
          "1–2 contoh nyata yang relevan.",
          "Minimal 3 contoh nyata yang relevan dan disebut jelas (apa, di mana, kapan).",
        ],
      },
      {
        name: "Kesimpulan",
        description: "Kesimpulan dan implikasi yang ditarik dari analisis.",
        levels: [
          "Tidak ada kesimpulan, atau hanya mengulang soal.",
          "Kesimpulan umum yang tidak mengikuti dari analisis.",
          "Kesimpulan mengikuti dari analisis.",
          "Kesimpulan mengikuti dari analisis dan memberi implikasi atau saran yang didukung penjelasan sebelumnya.",
        ],
      },
    ],
  },
  explanation: {
    name: "Penjelasan konsep atau proses",
    summary: "Siswa menjelaskan sebuah konsep, istilah, atau proses dengan kata-katanya sendiri.",
    criteria: [
      {
        name: "Ketepatan konsep",
        description: "Kebenaran isi dibandingkan materi pelajaran.",
        levels: [
          "Banyak kesalahan konsep.",
          "Sebagian benar, ada kesalahan konsep yang penting.",
          "Benar, dengan kekeliruan kecil.",
          "Benar seluruhnya dan tepat istilahnya.",
        ],
      },
      {
        name: "Kelengkapan",
        description: "Bagian-bagian penting dari konsep atau tahap-tahap proses.",
        levels: [
          "Hanya menyebut sebagian kecil.",
          "Menyebut sebagian, ada bagian penting yang terlewat.",
          "Hampir lengkap.",
          "Lengkap dan urutannya tepat.",
        ],
      },
      {
        name: "Contoh atau penerapan",
        description: "Contoh, ilustrasi, atau penerapan dalam situasi nyata.",
        levels: [
          "Tidak ada contoh.",
          "Contoh kurang tepat atau hanya menyalin dari materi.",
          "Contoh tepat.",
          "Contoh tepat dan dijelaskan kaitannya dengan konsep.",
        ],
      },
      {
        name: "Kejelasan",
        description: "Penjelasan mudah dipahami dengan kata-kata sendiri.",
        levels: [
          "Sulit dipahami.",
          "Dapat dipahami tetapi berbelit atau hanya menyalin definisi.",
          "Jelas dengan kata-kata sendiri.",
          "Jelas, runtut, dan ringkas dengan kata-kata sendiri.",
        ],
      },
    ],
  },
  response: {
    name: "Tanggapan atau refleksi",
    summary: "Siswa menanggapi bacaan, kasus, atau pengalaman, dan mengaitkannya.",
    criteria: [
      {
        name: "Pemahaman",
        description: "Pemahaman terhadap bacaan, kasus, atau materi yang ditanggapi.",
        levels: [
          "Salah memahami atau tidak menyinggung bahan yang ditanggapi.",
          "Memahami sebagian.",
          "Memahami gagasan utamanya.",
          "Memahami gagasan utama dan rinciannya yang penting.",
        ],
      },
      {
        name: "Pendapat beralasan",
        description: "Tanggapan atau penilaian pribadi beserta alasannya.",
        levels: [
          "Tidak ada pendapat.",
          "Ada pendapat tanpa alasan.",
          "Pendapat dengan alasan yang masuk akal.",
          "Pendapat dengan alasan yang kuat dan mempertimbangkan sisi lain.",
        ],
      },
      {
        name: "Keterkaitan",
        description: "Kaitan dengan pengalaman, kehidupan sehari-hari, atau materi lain.",
        levels: [
          "Tidak ada kaitan.",
          "Kaitan disebut tetapi tidak dijelaskan.",
          "Kaitan dijelaskan dengan cukup.",
          "Kaitan dijelaskan dengan mendalam dan bermakna.",
        ],
      },
      {
        name: "Kejelasan",
        description: "Susunan dan bahasa tanggapan.",
        levels: [
          "Sulit dipahami.",
          "Dapat dipahami tetapi kurang runtut.",
          "Jelas dan runtut.",
          "Jelas, runtut, dan efektif.",
        ],
      },
    ],
  },
};

const EN: Record<TemplateId, Template> = {
  argument: {
    name: "Argumentative essay",
    summary: "The student takes a position and defends it with reasons and evidence.",
    criteria: [
      {
        name: "Position (thesis)",
        description: "The student's main position on the question.",
        levels: [
          "No clear position, or does not answer the question.",
          "A position, but vague or shifting through the answer.",
          "A clear position that answers the question.",
          "A clear, firm position, carefully worded for the question.",
        ],
      },
      {
        name: "Reasons and evidence",
        description: "Reasons for the position, and evidence or examples for each.",
        levels: [
          "No reasons, or opinion only.",
          "1 reason, with weak or barely relevant evidence.",
          "2 relevant reasons, each with evidence or an example.",
          "At least 3 strong reasons, each with relevant, concrete evidence.",
        ],
      },
      {
        name: "Other views (counter-argument)",
        description: "Responds to a different or opposing view.",
        levels: [
          "No other view mentioned.",
          "Mentions another view without responding to it.",
          "Mentions another view and responds briefly.",
          "Mentions another view and rebuts it with convincing reasons or evidence.",
        ],
      },
      {
        name: "Reasoning and conclusion",
        description: "The line from position to reasons to conclusion.",
        levels: [
          "Disorganised, no conclusion.",
          "Gaps in reasoning; the conclusion only repeats the position.",
          "Organised; the conclusion follows from the reasons given.",
          "Tightly connected; the conclusion follows and adds meaning or implications.",
        ],
      },
    ],
  },
  analysis: {
    name: "Analysis (causes and effects)",
    summary: "The student takes a phenomenon apart: its causes, how it unfolds, its effects.",
    criteria: [
      {
        name: "Factors",
        description: "Causes or factors behind the phenomenon.",
        levels: [
          "No factors, or irrelevant ones.",
          "1 relevant factor.",
          "2 relevant factors, explained.",
          "At least 3 relevant factors, explained, with their roles told apart.",
        ],
      },
      {
        name: "Cause and effect",
        description: "How the factors lead to the phenomenon, step by step.",
        levels: [
          "No cause and effect explained.",
          "Names a link without explaining how it works.",
          "Explains the process fairly clearly, with small gaps.",
          "Explains the process fully and in order, without gaps.",
        ],
      },
      {
        name: "Evidence and examples",
        description: "Data, real events or examples supporting the analysis.",
        levels: [
          "No evidence or examples.",
          "General or made-up examples, no real event.",
          "1–2 relevant real examples.",
          "At least 3 relevant real examples, clearly identified (what, where, when).",
        ],
      },
      {
        name: "Conclusion",
        description: "The conclusion and implications drawn from the analysis.",
        levels: [
          "No conclusion, or only repeats the question.",
          "A general conclusion that does not follow from the analysis.",
          "A conclusion that follows from the analysis.",
          "A conclusion that follows, with implications or suggestions supported by the analysis.",
        ],
      },
    ],
  },
  explanation: {
    name: "Explaining a concept or process",
    summary: "The student explains a concept, term or process in their own words.",
    criteria: [
      {
        name: "Accuracy",
        description: "Correctness against the subject matter.",
        levels: [
          "Many misconceptions.",
          "Partly correct, with an important misconception.",
          "Correct, with minor slips.",
          "Fully correct, with precise terms.",
        ],
      },
      {
        name: "Completeness",
        description: "The key parts of the concept or the steps of the process.",
        levels: [
          "Only a small part.",
          "Some parts, with an important part missing.",
          "Nearly complete.",
          "Complete and in the right order.",
        ],
      },
      {
        name: "Examples or application",
        description: "Examples, illustrations or use in a real situation.",
        levels: [
          "No example.",
          "An unsuitable example, or copied from the material.",
          "A suitable example.",
          "A suitable example, with its link to the concept explained.",
        ],
      },
      {
        name: "Clarity",
        description: "Easy to follow, in the student's own words.",
        levels: [
          "Hard to follow.",
          "Understandable but convoluted, or a copied definition.",
          "Clear, in own words.",
          "Clear, organised and concise, in own words.",
        ],
      },
    ],
  },
  response: {
    name: "Response or reflection",
    summary: "The student responds to a text, case or experience and makes connections.",
    criteria: [
      {
        name: "Understanding",
        description: "Understanding of the text, case or material responded to.",
        levels: [
          "Misunderstands or ignores the material.",
          "Partial understanding.",
          "Understands the main idea.",
          "Understands the main idea and the important details.",
        ],
      },
      {
        name: "Reasoned opinion",
        description: "A personal response or judgement, with reasons.",
        levels: [
          "No opinion.",
          "An opinion without reasons.",
          "An opinion with sensible reasons.",
          "An opinion with strong reasons that weighs other sides.",
        ],
      },
      {
        name: "Connections",
        description: "Links to experience, daily life or other material.",
        levels: [
          "No connection.",
          "A connection named but not explained.",
          "A connection explained adequately.",
          "A deep, meaningful connection, well explained.",
        ],
      },
      {
        name: "Clarity",
        description: "Organisation and language of the response.",
        levels: [
          "Hard to follow.",
          "Understandable but poorly organised.",
          "Clear and organised.",
          "Clear, organised and effective.",
        ],
      },
    ],
  },
};

function lang(language: string) {
  return language.startsWith("en") ? "en" : "id";
}

export function templateInfo(id: TemplateId, language: string) {
  const t = (lang(language) === "en" ? EN : ID)[id];
  return { name: t.name, summary: t.summary };
}

/** A fresh copy of a template, with new ids, ready to edit. */
export function templateRubric(id: TemplateId, language: string): Rubric {
  const l = lang(language);
  const t = (l === "en" ? EN : ID)[id];
  return {
    id: newId(),
    name: t.name,
    question: "",
    criteria: t.criteria.map((c) => ({
      id: newId(),
      name: c.name,
      description: c.description,
      maxScore: 4,
      levels: c.levels
        .map((description, i) => ({
          id: newId(),
          label: LEVEL_NAMES[l][i] ?? "",
          description,
          minScore: i + 1,
          maxScore: i + 1,
        }))
        .reverse(),
    })),
  };
}
