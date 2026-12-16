import { useEffect, useRef, useState } from "react";
import { TextField } from "@radix-ui/themes";
import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";

export const MIN_WORKSPACE_SEARCH = 2;
const DEBOUNCE_MS = 300;

const normalize = (text) => {
  const trimmed = text.trim();
  return trimmed.length >= MIN_WORKSPACE_SEARCH ? trimmed : "";
};

const isTypingTarget = (element) =>
  Boolean(element) &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) || element.isContentEditable);

/**
 * T57: the dashboard's single search field. It searches while typing (debounced),
 * at once on Enter (USB barcode scanners type the code then Enter), and "/" focuses it.
 */
function WorkspaceSearch({ value, onSearch }) {
  const { t } = useTranslation();
  const [text, setText] = useState(value || "");
  const [previousValue, setPreviousValue] = useState(value);
  const inputRef = useRef(null);

  // The results header can clear the search from outside.
  if (value !== previousValue) {
    setPreviousValue(value);
    if (!value && normalize(text)) setText("");
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = normalize(text);
      if (next !== (value || "")) onSearch(next);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, value, onSearch]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(document.activeElement)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submit = (event) => {
    event.preventDefault();
    const next = normalize(text);
    if (next !== (value || "")) onSearch(next);
  };

  return (
    <form role="search" onSubmit={submit} className="workspace-search">
      <TextField.Root
        ref={inputRef}
        size="3"
        type="search"
        value={text}
        aria-label={t("workspace.search")}
        placeholder={t("workspace.searchPlaceholder")}
        onChange={(event) => setText(event.target.value)}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon aria-hidden="true" />
        </TextField.Slot>
        <TextField.Slot>
          <kbd className="workspace-search__key" aria-hidden="true">/</kbd>
        </TextField.Slot>
      </TextField.Root>
    </form>
  );
}

export default WorkspaceSearch;
