import {
  File,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
} from "lucide-react";
import type { IconPackId } from "../types";
import { detectLanguage } from "./language";

interface FileIconProps {
  name: string;
  isDir: boolean;
  expanded?: boolean;
  pack: IconPackId;
  size: "small" | "medium" | "large";
}

function getBadgeText(fileName: string): { text: string; bg: string } {
  const lower = fileName.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  switch (ext) {
    case "ts":
      return { text: "TS", bg: "#2563eb" };
    case "tsx":
      return { text: "TX", bg: "#0284c7" };
    case "js":
    case "mjs":
    case "cjs":
      return { text: "JS", bg: "#ca8a04" };
    case "jsx":
      return { text: "JX", bg: "#0891b2" };
    case "rs":
      return { text: "RS", bg: "#c2410c" };
    case "java":
      return { text: "JV", bg: "#ea580c" };
    case "gradle":
    case "kts":
      return { text: "GR", bg: "#0d9488" };
    case "xml":
      return { text: "XM", bg: "#d97706" };
    case "properties":
      return { text: "PR", bg: "#475569" };
    case "jar":
      return { text: "JR", bg: "#b45309" };
    case "class":
      return { text: "CL", bg: "#64748b" };
    case "py":
      return { text: "PY", bg: "#2563eb" };
    case "go":
      return { text: "GO", bg: "#0d9488" };
    case "json":
    case "jsonc":
      return { text: "{}", bg: "#a16207" };
    case "html":
    case "htm":
      return { text: "<>", bg: "#dc2626" };
    case "css":
    case "scss":
      return { text: "#", bg: "#7c3aed" };
    case "md":
    case "mdx":
      return { text: "MD", bg: "#475569" };
    case "yml":
    case "yaml":
    case "toml":
      return { text: "CF", bg: "#9333ea" };
    case "c":
    case "cpp":
    case "h":
    case "hpp":
      return { text: "C+", bg: "#be185d" };
    default:
      return { text: "FL", bg: "#475569" };
  }
}

export function FileIcon({
  name,
  isDir,
  expanded,
  pack,
  size,
}: FileIconProps) {
  if (pack === "minimal-text") {
    return null;
  }

  const px = size === "small" ? 13 : size === "large" ? 17 : 15;
  const monoColor = "#8b949e";

  if (isDir) {
    const folderColor = pack === "monochrome" ? monoColor : "#dcb67a";
    return expanded ? (
      <FolderOpen size={px} color={folderColor} />
    ) : (
      <Folder size={px} color={folderColor} />
    );
  }

  if (pack === "vibrant-badges") {
    const badge = getBadgeText(name);
    const boxSize = size === "small" ? 14 : size === "large" ? 18 : 16;
    return (
      <span
        className="vibrant-file-badge"
        style={{
          backgroundColor: badge.bg,
          width: `${boxSize}px`,
          height: `${boxSize}px`,
          fontSize: size === "small" ? "7.5px" : "8.5px",
        }}
      >
        {badge.text}
      </span>
    );
  }

  const lang = detectLanguage(name);
  const color = pack === "monochrome" ? monoColor : lang.badgeColor;
  const lower = name.toLowerCase();

  if (lower.endsWith(".json") || lower.endsWith(".jsonc")) {
    return <FileJson size={px - 1} color={color} />;
  }
  if (lower.endsWith(".md") || lower.endsWith(".txt")) {
    return <FileText size={px - 1} color={color} />;
  }
  if (lang.label === "Plain Text") {
    return <File size={px - 1} color={color} />;
  }
  return <FileCode2 size={px - 1} color={color} />;
}
