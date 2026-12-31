"use strict";

const vscode = require("vscode");
const path = require("path");
const {
  detectModel,
  getEmbedding,
  cosineSimilarity,
  chunkText,
  listTextFiles,
} = require("./rag-utils");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  /*
  ── RAG
  ──────────────────────────────────────────────────────────
  */

  async _runRag(query) {
    const ragBaseUrl = (
      this._cfg("ragBaseUrl") || "http://127.0.0.1:8038/v1"
    ).replace(/\/$/, "");
    const ragApiKey = this._cfg("ragApiKey") || "";
    const ragMaxFiles = this._cfg("ragMaxFiles") ?? 12;
    const topK = this._cfg("ragTopK") ?? 4;
    const chunkChars = this._cfg("ragChunkChars") ?? 1200;
    const overlapChars = this._cfg("ragChunkOverlapChars") ?? 180;
    const enableRewrite = this._cfg("enableRagQueryRewrite") ?? false;
    const enableCompression = this._cfg("enableRagContextCompression") ?? false;
    try {
      let effectiveQuery = query;
      if (enableRewrite) {
        const rewritten = await this.helperAgent.rewriteQuery(query);
        if (rewritten) effectiveQuery = rewritten;
      }
      let embModel = this._cfg("ragEmbeddingModel") || "";
      if (!embModel) {
        embModel =
          (await detectModel(ragBaseUrl, ragApiKey)) ||
          "text-embedding-ada-002";
      }
      const folders = vscode.workspace.workspaceFolders;
      if (!folders?.length) return "";
      const allChunks = [];
      let fileCount = 0;
      for (const folder of folders) {
        if (fileCount >= ragMaxFiles) break;
        const files = await listTextFiles(folder.uri, ragMaxFiles - fileCount);
        fileCount += files.length;
        for (const fileUri of files) {
          try {
            const bytes = await vscode.workspace.fs.readFile(fileUri);
            const text = Buffer.from(bytes).toString("utf8");
            const relPath = path.relative(folder.uri.fsPath, fileUri.fsPath);
            for (const chunk of chunkText(text, chunkChars, overlapChars)) {
              allChunks.push({ text: chunk, source: relPath });
            }
          } catch (_) {}
        }
      }
      if (!allChunks.length) return "";
      const queryVec = await getEmbedding(
        effectiveQuery,
        ragBaseUrl,
        embModel,
        ragApiKey,
      );
      if (!queryVec) return "";
      const scored = [];
      for (const chunk of allChunks) {
        const vec = await getEmbedding(
          chunk.text,
          ragBaseUrl,
          embModel,
          ragApiKey,
        );
        if (vec)
          scored.push({ ...chunk, score: cosineSimilarity(queryVec, vec) });
      }
      scored.sort((a, b) => b.score - a.score);
      const topChunks = scored.slice(0, topK);
      if (!topChunks.length) return "";
      let ragText = topChunks
        .map((c) => "[" + c.source + "]\n" + c.text)
        .join("\n\n---\n\n");
      if (enableCompression) {
        const compressed = await this.helperAgent.compressContext(ragText);
        if (compressed) ragText = compressed;
      }
      return "## Retrieved Workspace Context\n" + ragText;
    } catch (e) {
      console.error("[AgenticCoding] RAG error:", e.message);
      return "";
    }
  },

  /*
  ── History
  ──────────────────────────────────────────────────────────
  */
};
module.exports = actions;
