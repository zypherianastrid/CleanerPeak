import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

const NATIVE_UI_ELEMENTS = [
  "a",
  "button",
  "caption",
  "checkbox",
  "details",
  "dialog",
  "div",
  "fieldset",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "img",
  "input",
  "label",
  "legend",
  "li",
  "main",
  "meter",
  "nav",
  "ol",
  "optgroup",
  "option",
  "p",
  "progress",
  "section",
  "select",
  "span",
  "summary",
  "svg",
  "table",
  "tbody",
  "td",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
];

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "src-tauri/**",
      "CleanerPeak UI Design-project/**",
      "node_modules/**",
      "src/lib/bindings.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    settings: {
      react: {
        version: "detect",
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    rules: {
      "react/forbid-elements": [
        "error",
        {
          forbid: NATIVE_UI_ELEMENTS.map((element) => ({
            element,
            message: `Use custom UI components from "@/components/ui" instead of native <${element}>.`,
          })),
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/]",
          message:
            'Native HTML/SVG elements are forbidden outside "src/components/ui/". Use a custom design-system component instead.',
        },
      ],
    },
  },
  eslintConfigPrettier,
);
