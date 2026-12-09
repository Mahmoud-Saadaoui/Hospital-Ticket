import { describe, expect, it } from "vitest";
import fr from "../locales/fr.json";
import en from "../locales/en.json";
import ar from "../locales/ar.json";

const locales = { fr, en, ar };

// Source files only; src/test/ helpers register their own test-only resources.
const sources = import.meta.glob(["../**/*.jsx", "!../test/**", "!../**/*.test.jsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

// t("key") / t('key') / t(`key`) with a literal key (no interpolation).
const KEY_CALL = /\bt\(\s*(["'`])([^"'`$]+?)\1/g;

const lookup = (messages, key) =>
  key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), messages);

const hasKey = (messages, key) =>
  typeof lookup(messages, key) === "string" || typeof lookup(messages, `${key}_one`) === "string";

const flatten = (node, prefix = "") =>
  Object.entries(node).flatMap(([key, value]) =>
    value && typeof value === "object" ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]
  );

describe("i18n parity", () => {
  it("scans some source files", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
  });

  it("every literal t() key used in src/**/*.jsx exists in fr, en, and ar", () => {
    const missing = [];
    for (const [file, code] of Object.entries(sources)) {
      for (const [, , key] of code.matchAll(KEY_CALL)) {
        for (const [language, messages] of Object.entries(locales)) {
          if (!hasKey(messages, key)) missing.push(`${language}: ${key} (${file})`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("fr, en, and ar have identical key sets", () => {
    const keySets = Object.fromEntries(
      Object.entries(locales).map(([language, messages]) => [language, new Set(flatten(messages))])
    );
    const diffs = [];
    for (const [language, keys] of Object.entries(keySets)) {
      for (const [other, otherKeys] of Object.entries(keySets)) {
        for (const key of keys) {
          if (!otherKeys.has(key)) diffs.push(`${key} is in ${language} but not in ${other}`);
        }
      }
    }
    expect(diffs).toEqual([]);
  });
});
