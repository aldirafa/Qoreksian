import type * as React from "react";
import { useCallback, useLayoutEffect, useRef } from "react";

import { cn } from "@/lib/utils";

// Chromium (Windows) grows the box with `field-sizing: content`; older WebKit needs a hand.
const growsByItself =
  typeof CSS !== "undefined" && typeof CSS.supports === "function"
    ? CSS.supports("field-sizing", "content")
    : true;

function fitHeight(el: HTMLTextAreaElement | null) {
  if (!el || growsByItself) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

function Textarea({ className, ref, onInput, ...props }: React.ComponentProps<"textarea">) {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      inner.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );
  // Resize when the value changes from outside, e.g. when an AI result arrives.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-fit whenever the value changes
  useLayoutEffect(() => fitHeight(inner.current), [props.value]);

  return (
    <textarea
      ref={setRef}
      data-slot="textarea"
      onInput={(e) => {
        fitHeight(e.currentTarget);
        onInput?.(e);
      }}
      className={cn(
        "placeholder:text-muted-foreground dark:bg-input/30 border-input flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
