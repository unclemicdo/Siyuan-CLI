import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { isAxiosError, type AxiosInstance } from "axios";
import { SiyuanCliError } from "./errors.js";
import type { SiyuanEnvelope, SqlQueryResult } from "./types.js";

export class SiyuanClient {
  constructor(private readonly http: AxiosInstance) {}

  async version(): Promise<unknown> {
    return this.post("/api/system/version", {});
  }

  async bootProgress(): Promise<unknown> {
    return this.post("/api/system/bootProgress", {});
  }

  async time(): Promise<unknown> {
    return this.post("/api/system/currentTime", {});
  }

  async listNotebooks(): Promise<unknown> {
    return this.post("/api/notebook/lsNotebooks", {});
  }

  async getWorkspaceInfo(): Promise<unknown> {
    return this.post("/api/system/getWorkspaceInfo", {});
  }

  async getWorkspaces(): Promise<unknown> {
    return this.post("/api/system/getWorkspaces", {});
  }

  async createNotebook(name: string): Promise<unknown> {
    return this.post("/api/notebook/createNotebook", { name });
  }

  async notebookStatus(notebook: string): Promise<unknown> {
    const value = await this.post<Record<string, unknown>>("/api/notebook/getNotebookConf", { notebook });
    const capabilities = value.documentCapabilities as Record<string, unknown> | undefined;
    // Only expose readiness metadata, never notebook configuration or secrets.
    return { id: value.box, name: value.name, indexState: capabilities?.indexState ?? null };
  }

  async removeNotebook(notebook: string): Promise<unknown> {
    return this.post("/api/notebook/removeNotebook", { notebook });
  }

  async removeUnusedAsset(path: string): Promise<unknown> {
    return this.post("/api/asset/removeUnusedAsset", { path });
  }

  async removeUnusedAttributeView(id: string): Promise<unknown> {
    return this.post("/api/av/removeUnusedAttributeView", { id });
  }

  async openNotebook(notebook: string): Promise<unknown> {
    return this.post("/api/notebook/openNotebook", { notebook });
  }

  async closeNotebook(notebook: string): Promise<unknown> {
    return this.post("/api/notebook/closeNotebook", { notebook });
  }

  async createDoc(payload: {
    notebook: string;
    path: string;
    markdown?: string;
  }): Promise<unknown> {
    return this.post("/api/filetree/createDocWithMd", payload);
  }

  async renameDoc(id: string, title: string): Promise<unknown> {
    return this.post("/api/filetree/renameDocByID", { id, title });
  }

  async moveDocs(fromIDs: string[], toID: string): Promise<unknown> {
    return this.post("/api/filetree/moveDocsByID", { fromIDs, toID });
  }

  async removeDoc(id: string, force?: boolean): Promise<unknown> {
    return this.post("/api/filetree/removeDocByID", {
      id,
      ...(typeof force === "boolean" ? { force } : {})
    });
  }

  async getHPathByPath(payload: {
    notebook?: string;
    path: string;
  }): Promise<unknown> {
    return this.post("/api/filetree/getHPathByPath", payload);
  }

  async getHPathByID(id: string, signal?: AbortSignal): Promise<unknown> {
    return this.post("/api/filetree/getHPathByID", { id }, signal ? { signal } : undefined);
  }

  async exportMarkdown(id: string): Promise<unknown> {
    return this.post("/api/export/exportMdContent", { id });
  }

  async getDocOutline(id: string): Promise<unknown> {
    return this.post("/api/outline/getDocOutline", { id });
  }

  async exportResources(payload: {
    paths: string[];
    name?: string;
  }): Promise<unknown> {
    return this.post("/api/export/exportResources", payload);
  }

  async getBlockKramdown(id: string): Promise<unknown> {
    return this.post("/api/block/getBlockKramdown", { id });
  }

  async getBlockKramdowns(ids: string[], signal?: AbortSignal): Promise<unknown> {
    return this.post("/api/block/getBlockKramdowns", { ids }, signal ? { signal } : undefined);
  }

  async getBlockBreadcrumb(id: string, signal?: AbortSignal): Promise<unknown> {
    return this.post("/api/block/getBlockBreadcrumb", { id }, signal ? { signal } : undefined);
  }

  async getBlockInfo(id: string): Promise<unknown> {
    return this.post("/api/block/getBlockInfo", { id });
  }

  async appendBlock(payload: {
    parentID: string;
    data: string;
    dataType: "markdown" | "dom";
  }): Promise<unknown> {
    return this.post("/api/block/appendBlock", payload);
  }

  async prependBlock(payload: {
    parentID: string;
    data: string;
    dataType: "markdown" | "dom";
  }): Promise<unknown> {
    return this.post("/api/block/prependBlock", payload);
  }

  async insertBlock(payload: {
    nextID?: string;
    previousID?: string;
    parentID?: string;
    data: string;
    dataType: "markdown" | "dom";
  }): Promise<unknown> {
    return this.post("/api/block/insertBlock", payload);
  }

  async updateBlock(payload: {
    id: string;
    data: string;
    dataType: "markdown" | "dom";
  }): Promise<unknown> {
    return this.post("/api/block/updateBlock", payload);
  }

  async getChildBlocks(id: string, signal?: AbortSignal): Promise<unknown> {
    return this.post("/api/block/getChildBlocks", { id }, signal ? { signal } : undefined);
  }

  async deleteBlock(id: string): Promise<unknown> {
    return this.post("/api/block/deleteBlock", { id });
  }

  async getBlockAttrs(id: string): Promise<unknown> {
    return this.post("/api/attr/getBlockAttrs", { id });
  }

  async setBlockAttrs(id: string, attrs: Record<string, unknown>): Promise<unknown> {
    return this.post("/api/attr/setBlockAttrs", { id, attrs });
  }

  async getAttributeView(id: string): Promise<unknown> {
    return this.post("/api/av/getAttributeView", { id });
  }

  async getAttributeViewKeysByAvID(avID: string): Promise<unknown> {
    return this.post("/api/av/getAttributeViewKeysByAvID", { avID });
  }

  async getAttributeViewPrimaryKeyValues(payload: {
    id: string;
    keyword?: string;
    page?: number;
    pageSize?: number;
  }): Promise<unknown> {
    return this.post("/api/av/getAttributeViewPrimaryKeyValues", payload);
  }

  async searchAttributeView(payload: {
    keyword: string;
    excludes?: string[];
    includeViewMatches?: boolean;
  }): Promise<unknown> {
    return this.post("/api/av/searchAttributeView", payload);
  }

  async searchAttributeViewRelationKey(payload: {
    avID: string;
    keyword: string;
  }): Promise<unknown> {
    return this.post("/api/av/searchAttributeViewRelationKey", payload);
  }

  async getAttributeViewFilterSort(payload: {
    id: string;
    blockID: string;
  }): Promise<unknown> {
    return this.post("/api/av/getAttributeViewFilterSort", payload);
  }

  async renderAttributeView(payload: {
    id: string;
    viewID?: string;
    blockID?: string;
    query?: string;
    page?: number;
    pageSize?: number;
    groupPaging?: Record<string, unknown>;
    createIfNotExist?: boolean;
  }): Promise<unknown> {
    return this.post("/api/av/renderAttributeView", payload);
  }

  async getIDsByHPath(payload: {
    notebook: string;
    path: string;
  }): Promise<unknown> {
    return this.post("/api/filetree/getIDsByHPath", payload);
  }

  async resolveDocPath(payload: {
    notebook: string;
    start: { kind: "root" } | { kind: "document"; id: string };
    segments: string[];
  }): Promise<unknown> {
    return this.post("/api/filetree/resolveDocPath", payload);
  }

  async flushTransaction(): Promise<unknown> {
    return this.post("/api/sqlite/flushTransaction", {});
  }

  async setAttributeViewBlockAttr(payload: {
    avID: string;
    keyID: string;
    itemID: string;
    value: unknown;
    valueType?: string;
  }): Promise<unknown> {
    return this.post("/api/av/setAttributeViewBlockAttr", payload);
  }

  async addAttributeViewKey(payload: {
    avID: string;
    keyID: string;
    keyName: string;
    keyType: string;
    keyIcon?: string;
    previousKeyID?: string;
  }): Promise<unknown> {
    return this.post("/api/av/addAttributeViewKey", payload);
  }

  async updateAttributeViewKey(payload: {
    avID: string;
    keyID: string;
    keyName?: string;
    keyType?: string;
    keyIcon?: string;
  }): Promise<unknown> {
    const doOperations: Array<Record<string, unknown>> = [];

    if (payload.keyName !== undefined || payload.keyType !== undefined) {
      doOperations.push({
        action: "updateAttrViewCol",
        avID: payload.avID,
        id: payload.keyID,
        name: payload.keyName ?? "",
        type: payload.keyType ?? ""
      });
    }

    if (payload.keyIcon !== undefined) {
      doOperations.push({
        action: "setAttrViewColIcon",
        avID: payload.avID,
        id: payload.keyID,
        data: payload.keyIcon
      });
    }

    if (doOperations.length === 0) {
      throw new SiyuanCliError(
        "VALIDATION_MISSING_MUTATION",
        "at least one mutation option must be provided"
      );
    }

    return this.post("/api/transactions", {
      reqId: Date.now(),
      transactions: [{ doOperations, undoOperations: [] }]
    });
  }

  async removeAttributeViewKey(payload: {
    avID: string;
    keyID: string;
    removeRelationDest?: boolean;
  }): Promise<unknown> {
    return this.post("/api/av/removeAttributeViewKey", payload);
  }

  async addAttributeViewBlocks(payload: {
    avID: string;
    srcs: Array<{
      id?: string;
      itemID?: string;
      isDetached: boolean;
      content?: string;
    }>;
  }): Promise<unknown> {
    return this.post("/api/av/addAttributeViewBlocks", payload);
  }

  async removeAttributeViewBlocks(payload: {
    avID: string;
    srcIDs: string[];
  }): Promise<unknown> {
    return this.post("/api/av/removeAttributeViewBlocks", payload);
  }

  async setAttributeViewName(avID: string, name: string): Promise<unknown> {
    return this.post("/api/transactions", {
      reqId: Date.now(),
      transactions: [
        {
          doOperations: [{ action: "setAttrViewName", id: avID, data: name }],
          undoOperations: [],
        },
      ],
    });
  }

  async getTags(payload: {
    sort?: number;
    app: string;
    ignoreMaxListHint: boolean;
  }): Promise<unknown> {
    return this.post("/api/tag/getTag", payload);
  }

  async renameTag(oldLabel: string, newLabel: string): Promise<unknown> {
    return this.post("/api/tag/renameTag", { oldLabel, newLabel });
  }

  async removeTag(label: string): Promise<unknown> {
    return this.post("/api/tag/removeTag", { label });
  }

  async renderTemplate(payload: {
    id: string;
    path: string;
    preview?: boolean;
    mode?: "preview" | "editorInsert";
    httpConfirmToken?: string;
  }): Promise<unknown> {
    return this.post("/api/template/render", payload);
  }

  async renderSprig(payload: {
    template: string;
  }): Promise<unknown> {
    return this.post("/api/template/renderSprig", payload);
  }

  async uploadAsset(payload: {
    filePath: string;
    uploadName?: string;
  }): Promise<unknown> {
    const fileBytes = await readFile(payload.filePath);
    const fileName = payload.uploadName?.trim() || basename(payload.filePath);
    const formData = new FormData();
    formData.append(
      "file[]",
      new File([fileBytes], fileName),
      fileName
    );

    return this.post("/api/asset/upload", formData, {
      headers: {
        // Let the runtime/adapter set the multipart boundary instead of the default JSON header.
        "Content-Type": undefined
      }
    });
  }

  async setDocTags(id: string, tags: string): Promise<unknown> {
    return this.setBlockAttrs(id, { tags });
  }

  async refreshBacklink(id: string): Promise<unknown> {
    return this.post("/api/ref/refreshBacklink", { id });
  }

  async getBacklink(payload: {
    id: string;
    k: string;
    mk: string;
    sort?: string | number;
    mSort?: string | number;
    containChildren?: boolean;
  }): Promise<unknown> {
    // SiYuan removed /api/ref/getBacklink; the public replacement is getBacklink2.
    // Contracted fields sort/mSort are JSON strings (kernel atoi's them).
    const body: Record<string, unknown> = {
      id: payload.id,
      k: payload.k,
      mk: payload.mk
    };
    if (payload.sort !== undefined) {
      body.sort = String(payload.sort);
    }
    if (payload.mSort !== undefined) {
      body.mSort = String(payload.mSort);
    }
    if (payload.containChildren !== undefined) {
      body.containChildren = payload.containChildren;
    }
    return this.post("/api/ref/getBacklink2", body);
  }

  async getBacklinkDoc(payload: {
    defID: string;
    refTreeID: string;
    keyword: string;
    containChildren?: boolean;
    highlight?: boolean;
  }): Promise<unknown> {
    return this.post("/api/ref/getBacklinkDoc", payload);
  }

  async getBackmentionDoc(payload: {
    defID: string;
    refTreeID: string;
    keyword: string;
    containChildren?: boolean;
    highlight?: boolean;
  }): Promise<unknown> {
    return this.post("/api/ref/getBackmentionDoc", payload);
  }

  async transferBlockRef(payload: {
    fromID: string;
    toID: string;
    refIDs?: string[];
  }): Promise<unknown> {
    return this.post("/api/block/transferBlockRef", payload);
  }

  async getGraph(payload: {
    k: string;
    conf: Record<string, unknown>;
    reqId: string;
  }): Promise<unknown> {
    return this.post("/api/graph/getGraph", payload);
  }

  async getLocalGraph(payload: {
    id: string;
    k: string;
    conf: Record<string, unknown>;
    reqId: string;
  }): Promise<unknown> {
    return this.post("/api/graph/getLocalGraph", payload);
  }

  async resetGraph(): Promise<unknown> {
    return this.post("/api/graph/resetGraph", {});
  }

  async resetLocalGraph(): Promise<unknown> {
    return this.post("/api/graph/resetLocalGraph", {});
  }

  async getConf(): Promise<unknown> {
    return this.post("/api/system/getConf", {});
  }

  async setAI(ai: Record<string, unknown>): Promise<unknown> {
    return this.post("/api/setting/setAI", ai);
  }

  async testEmbeddingModel(): Promise<unknown> {
    return this.post("/api/ai/testEmbeddingModel", {});
  }

  async getEmbeddingStat(signal?: AbortSignal): Promise<unknown> {
    return this.post("/api/ai/embeddingStat", {}, signal ? { signal } : undefined);
  }

  async reindexEmbedding(): Promise<unknown> {
    return this.post("/api/ai/reindexEmbedding", {});
  }

  async retryFailedEmbedding(): Promise<unknown> {
    return this.post("/api/ai/retryFailedEmbedding", {});
  }

  async fullTextSearchBlock(payload: {
    query: string;
    method: number;
    notebook?: string;
    types?: Record<string, boolean>;
    groupBy?: number;
    orderBy?: number;
    searchHPath?: boolean;
    page: number;
    pageSize: number;
    signal?: AbortSignal;
  }): Promise<unknown> {
    // SearchBlockRequest has no `notebook` field; the kernel derives its box
    // filter from the first segment of each `paths` entry.
    const body: Record<string, unknown> = {
      query: payload.query,
      method: payload.method,
      page: payload.page,
      pageSize: payload.pageSize
    };
    if (payload.notebook !== undefined) {
      body.paths = [payload.notebook];
    }
    if (payload.types !== undefined) {
      body.types = payload.types;
    }
    if (payload.groupBy !== undefined) {
      body.groupBy = payload.groupBy;
    }
    if (payload.orderBy !== undefined) {
      body.orderBy = payload.orderBy;
    }
    if (payload.searchHPath !== undefined) {
      body.searchHPath = payload.searchHPath;
    }
    return this.post("/api/search/fullTextSearchBlock", body, payload.signal ? { signal: payload.signal } : undefined);
  }

  async semanticSearchBlock(payload: {
    query: string;
    notebook?: string;
    types?: Record<string, boolean>;
    groupBy?: number;
    page: number;
    pageSize: number;
    signal?: AbortSignal;
  }): Promise<unknown> {
    // Same kernel rule as fullTextSearchBlock: the box filter comes from
    // `paths[0]`, not from a `notebook` field.
    const body: Record<string, unknown> = {
      query: payload.query,
      page: payload.page,
      pageSize: payload.pageSize
    };
    if (payload.notebook !== undefined) {
      body.paths = [payload.notebook];
    }
    if (payload.types !== undefined) {
      body.types = payload.types;
    }
    if (payload.groupBy !== undefined) {
      body.groupBy = payload.groupBy;
    }
    return this.post("/api/search/semanticSearchBlock", body, payload.signal ? { signal: payload.signal } : undefined);
  }

  async querySql(stmt: string): Promise<unknown> {
    return this.post("/api/query/sql", { stmt });
  }

  async querySqlWithMeta(stmt: string): Promise<SqlQueryResult> {
    const envelope = await this.postEnvelope<unknown>("/api/query/sql", { stmt });
    return {
      data: envelope.data,
      ...(typeof envelope.limit === "number" && Number.isFinite(envelope.limit)
        ? { limit: envelope.limit }
        : {}),
      ...(typeof envelope.truncated === "boolean"
        ? { truncated: envelope.truncated }
        : {})
    };
  }

  async post<T>(
    endpoint: string,
    body: unknown,
    config?: { headers?: Record<string, string | undefined>; signal?: AbortSignal }
  ): Promise<T> {
    const envelope = await this.postEnvelope<T>(endpoint, body, config);
    return envelope.data;
  }

  private async postEnvelope<T>(
    endpoint: string,
    body: unknown,
    config?: { headers?: Record<string, string | undefined>; signal?: AbortSignal }
  ): Promise<SiyuanEnvelope<T>> {
    try {
      const response = config
        ? await this.http.post<SiyuanEnvelope<T>>(endpoint, body, config)
        : await this.http.post<SiyuanEnvelope<T>>(endpoint, body);
      const envelope = response.data;

      if (!isEnvelope(envelope)) {
        throw new SiyuanCliError(
          "API_INVALID_RESPONSE",
          "SiYuan API returned an invalid response envelope",
          { endpoint }
        );
      }

      if (envelope.code !== 0) {
        throw new SiyuanCliError("API_RESPONSE_ERROR", envelope.msg, {
          endpoint,
          response_code: envelope.code
        });
      }

      return envelope;
    } catch (error) {
      if (error instanceof SiyuanCliError) {
        throw error;
      }

      if (isAxiosError(error)) {
        throw new SiyuanCliError(
          "API_NETWORK_ERROR",
          "Failed to reach SiYuan API",
          {
            endpoint,
            status: error.response?.status ?? null,
            axios_code: error.code ?? null
          }
        );
      }

      throw new SiyuanCliError(
        "API_NETWORK_ERROR",
        "Failed to reach SiYuan API",
        { endpoint }
      );
    }
  }

}

function isEnvelope<T>(value: unknown): value is SiyuanEnvelope<T> {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<SiyuanEnvelope<T>>;
  return (
    typeof candidate.code === "number" &&
    typeof candidate.msg === "string" &&
    Object.prototype.hasOwnProperty.call(candidate, "data")
  );
}
