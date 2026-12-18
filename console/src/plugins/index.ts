import type { BytemdPlugin, BytemdEditorContext } from "bytemd";
import rehypeSlug from "rehype-slug-custom-id";
import useVim from "codemirror-ssr/keymap/vim";
export { markdownTable } from "./markdown-table";
export { mermaidPlugin, renderMermaidInHtml } from "./mermaid";

export function pluginSlug(): BytemdPlugin {
  return {
    rehype: (processor) => processor.use(rehypeSlug, { enableCustomId: true }),
  };
}

export function haloContent(): BytemdPlugin {
  return {
    viewerEffect({ markdownBody }) {
      markdownBody.classList.add("halo-content");

      return () => {
        markdownBody.classList.remove("halo-content");
      };
    },
  };
}

export function vim(): BytemdPlugin {
  return {
    editorEffect(ctx: BytemdEditorContext) {
      useVim(ctx.codemirror);
      ctx.editor.setOption("keyMap", "vim");
    },
  };
}
