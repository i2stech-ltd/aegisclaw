import type { RawPageData } from "./types.ts";

export function collectPageData(): RawPageData {
  const limit = 20000;
  const clip = (value: string): string => (value.length > limit ? value.slice(0, limit) : value);
  const secrets: string[] = [];

  const fields = document.querySelectorAll(
    'input[type="password"], input[type="hidden"], input[data-secret], input[autocomplete="one-time-code"], input[autocomplete="new-password"], textarea[data-secret]',
  );
  fields.forEach((field) => {
    const value =
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
        ? field.value
        : "";
    const attribute = field.getAttribute("value") ?? "";
    if (value.length >= 4) secrets.push(clip(value));
    if (attribute.length >= 4) secrets.push(clip(attribute));
  });

  const marked = document.querySelectorAll("[data-secret], [data-redact]");
  marked.forEach((node) => {
    const text = (node.textContent ?? "").trim();
    if (text.length >= 4) secrets.push(clip(text));
  });

  const selectionNode = typeof globalThis.getSelection === "function"
    ? globalThis.getSelection()
    : null;
  const selection = selectionNode === null ? "" : selectionNode.toString();
  const bodyText = document.body === null ? "" : document.body.innerText;

  return {
    url: clip(location.href),
    title: clip(document.title),
    selection: clip(selection),
    bodyText: clip(bodyText),
    secretValues: secrets.slice(0, 100).map((value) => value.slice(0, 500)),
  };
}
