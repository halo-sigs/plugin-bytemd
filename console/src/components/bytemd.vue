<script setup lang="ts">
import { Editor } from "@bytemd/vue-next";
import gfm from "@bytemd/plugin-gfm";
import {
  haloContent,
  markdownTable,
  mermaidPlugin,
  pluginSlug,
  renderMermaidInHtml,
  vim,
} from "../plugins";
import {
  getProcessor,
  type BytemdEditorContext,
  type BytemdPlugin,
} from "bytemd";
import { computed, watch, onMounted, ref } from "vue";
import { allowInlineStyles } from "../utils/sanitize";
import math from "@bytemd/plugin-math";
import breaks from "@bytemd/plugin-breaks";
import type { AttachmentLike } from "@halo-dev/ui-shared";
import { consoleApiClient, ucApiClient } from "@halo-dev/api-client";
import "bytemd/dist/index.css";
import "@halo-dev/content-css/content.css";
import "../styles/main.scss";

const basePlugins: BytemdPlugin[] = [
  gfm(),
  haloContent(),
  pluginSlug(),
  mermaidPlugin(),
  math(),
  breaks(),
  {
    actions: [
      {
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 48 48"><g fill="none"><path fill="currentColor" d="M44 24a2 2 0 1 0-4 0h4ZM24 8a2 2 0 1 0 0-4v4Zm15 32H9v4h30v-4ZM8 39V9H4v30h4Zm32-15v15h4V24h-4ZM9 8h15V4H9v4Zm0 32a1 1 0 0 1-1-1H4a5 5 0 0 0 5 5v-4Zm30 4a5 5 0 0 0 5-5h-4a1 1 0 0 1-1 1v4ZM8 9a1 1 0 0 1 1-1V4a5 5 0 0 0-5 5h4Z"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="4" d="m6 35l10.693-9.802a2 2 0 0 1 2.653-.044L32 36m-4-5l4.773-4.773a2 2 0 0 1 2.615-.186L42 31M30 12h12m-6-6v12"/></g></svg>',
        title: "Attachment",
        handler: {
          type: "action",
          click: (context: BytemdEditorContext): void => {
            editorContext.value = context;
            attachmentSelectorModal.value = true;
          },
        },
      },
    ],
  },
];

const createPlugins = (useVimKeymap = false): BytemdPlugin[] => {
  return [...basePlugins, useVimKeymap ? vim() : markdownTable()];
};

const plugins = ref<BytemdPlugin[]>(createPlugins());
const configLoaded = ref(false);
const inlineStylesEnabled = ref(false);
const sanitize = computed(() =>
  inlineStylesEnabled.value ? allowInlineStyles : undefined
);
let contentRenderVersion = 0;

const VIM_KEYMAP_NAME = "vim";

const props = defineProps({
  raw: {
    type: String,
    required: false,
    default: "",
  },
  content: {
    type: String,
    required: false,
    default: "",
  },
});

const emit = defineEmits<{
  (event: "update:raw", value: string): void;
  (event: "update:content", value: string): void;
  (event: "update", value: string): void;
}>();

const handleChange = (v: string) => {
  emit("update:raw", v);

  if (v !== props.raw) {
    emit("update", v);
  }
};

type UploadContext = "console" | "uc";

interface BytemdPluginConfig {
  basic?: {
    keymap?: string;
    allowInlineStyles?: boolean;
  };
}

const matchesPathPrefix = (pathname: string, prefix: string) => {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
};

const getUploadContext = (): UploadContext => {
  const { pathname } = window.location;

  if (matchesPathPrefix(pathname, "/console")) {
    return "console";
  }

  if (matchesPathPrefix(pathname, "/uc")) {
    return "uc";
  }

  throw new Error(`Unsupported upload context: ${pathname}`);
};

const uploadAttachment = async (file: File, context: UploadContext) => {
  if (context === "console") {
    const { data } =
      await consoleApiClient.storage.attachment.uploadAttachmentForConsole({
        file,
      });
    return data;
  }

  const { data } = await ucApiClient.storage.attachment.uploadAttachmentForUc({
    file,
  });
  return data;
};

const handleUploadImages = async (files: File[]) => {
  const uploadContext = getUploadContext();

  return await Promise.all(
    files.map(async (file) => {
      const data = await uploadAttachment(file, uploadContext);
      const url = data.status?.permalink;

      if (!url) {
        throw new Error("Uploaded attachment has no permalink.");
      }

      return {
        url,
        alt: data.spec.displayName || file.name,
      };
    })
  );
};

onMounted(async () => {
  try {
    const { data } = await consoleApiClient.plugin.plugin.fetchPluginJsonConfig(
      {
        name: "PluginBytemd",
      }
    );

    const configMapData = data as BytemdPluginConfig;
    inlineStylesEnabled.value =
      configMapData?.basic?.allowInlineStyles === true;

    if (configMapData?.basic?.keymap === VIM_KEYMAP_NAME) {
      plugins.value = createPlugins(true);
    }
  } catch {
    // ignore this
  } finally {
    configLoaded.value = true;
  }
});

watch(
  [() => props.raw, plugins, sanitize, configLoaded],
  async ([value, currentPlugins, currentSanitize, loaded]) => {
    if (!loaded) {
      return;
    }

    const version = ++contentRenderVersion;
    const processor = getProcessor({
      plugins: currentPlugins,
      sanitize: currentSanitize,
    }).processSync(value);
    const content = await renderMermaidInHtml(processor.toString());

    if (version === contentRenderVersion) {
      emit("update:content", content);
    }
  },
  {
    immediate: true,
  }
);

// attachment selector
const attachmentSelectorModal = ref(false);
const editorContext = ref<BytemdEditorContext>();
const onAttachmentSelect = (attachments: AttachmentLike[]) => {
  if (!attachments.length) {
    return;
  }

  attachments.forEach((attachment) => {
    if (typeof attachment === "string") {
      editorContext.value?.appendBlock(`![](${attachment})`);
    } else if ("url" in attachment) {
      editorContext.value?.appendBlock(
        `![${attachment.alt || attachment.mediaType || ""}](${attachment.url})`
      );
    } else if ("spec" in attachment) {
      const { mediaType, displayName } = attachment.spec;
      const { permalink } = attachment.status || {};

      if (mediaType?.startsWith("image/")) {
        editorContext.value?.appendBlock(`![${displayName}](${permalink})`);
        return;
      }

      if (mediaType?.startsWith("video/")) {
        editorContext.value?.appendBlock(`<video src="${permalink}"></video>`);
        return;
      }

      if (mediaType?.startsWith("audio/")) {
        editorContext.value?.appendBlock(`<audio src="${permalink}"></audio>`);
        return;
      }

      editorContext.value?.appendBlock(`[${displayName}](${permalink})`);
    }
  });

  attachmentSelectorModal.value = false;
  editorContext.value = undefined;
};
</script>

<template>
  <section class="bytemd-wrapper">
    <Editor
      v-if="configLoaded"
      :value="raw"
      :plugins="plugins"
      :sanitize="sanitize"
      :upload-images="handleUploadImages"
      @change="handleChange"
    />
    <AttachmentSelectorModal
      v-if="attachmentSelectorModal"
      @select="onAttachmentSelect"
      @close="attachmentSelectorModal = false"
    />
  </section>
</template>
