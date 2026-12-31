const fs = require("fs");
const path = require("path");
try {
  let html = fs.readFileSync("media/chat.html", "utf8");
  html = html.replace(
    new RegExp(
      "\\s*<button " +
        'onclick="showManualDialog\\(\\)".*' +
        "?📚 메뉴얼<\\/button>\\s*<span i" +
        'd="db-badge".*?DB<\\/span>',
      "",
    ),
    "",
  );
  html = html.replace(
    new RegExp(
      '\\s*<div id="manual-dialog">[\\s\\S' +
        "]*?<\\/div>\\s*(?=<div " +
        'id="messages">)',
      "",
    ),
    "",
  );
  html = html.replace(
    /\s*<option value="book">Book \(번역\/정리\)<\/option>/,
    "",
  );
  fs.writeFileSync("media/chat.html", html);
  let js = fs.readFileSync("media/chat.js", "utf8");
  js = js.replace(
    new RegExp(
      "\\s*let lastTranslationId = " +
        "null;\\s*let lastDocumentId = " +
        "null;\\s*let lastApproveBtn = " +
        "null;",
      "",
    ),
    "",
  );
  js = js.replace(
    new RegExp(
      "\\s*function saveToDB\\(\\) " +
        "\\{[\\s\\S]*?(?=function " +
        "adjustTextarea\\(\\))",
      "g",
    ),
    "\n\n",
  );
  js = js.replace(/\s*lastTranslationId = null;\s*lastDocumentId = null;/, "");
  js = js.replace(
    new RegExp(
      "\\s*if \\(lastTranslationId\\) " +
        "\\{[\\s\\S]*?currentMsgEl\\.appendCh" +
        "ild\\(tag\\);\\s*\\}",
      "",
    ),
    "",
  );
  js = js.replace(
    new RegExp(
      "\\s*case 'book_autoSaved': " +
        "\\{[\\s\\S]*?(?=case " +
        "'updateModels': \\{)",
      "",
    ),
    "\n    ",
  );
  fs.writeFileSync("media/chat.js", js);
  let prov = fs.readFileSync("src/provider.js", "utf8");
  prov = prov.replace(
    new RegExp(
      "\\s*const bookDbServer = " +
        "path\\.join[\\s\\S]*?VS Code " +
        '재시작\\."\\);\\s*\\}',
      "",
    ),
    "",
  );
  prov = prov.replace(/\s*case "webviewReady": \{[\s\S]*?break;\s*\}/, "");
  prov = prov.replace(/\s*case "saveToDB":[\s\S]*?break;/, "");
  prov = prov.replace(
    new RegExp(
      '\\s*case "book_permitApproval": ' +
        "\\{[\\s\\S]*?await " +
        "this\\._bookSaveManual\\(msg\\);\\s*" +
        "break;",
      "",
    ),
    "",
  );
  prov = prov.replace(
    new RegExp(
      "\\s*\\/\\/\\s*── Book DB helpers " +
        "──[\\s\\S]*?(?=\\/\\/\\s*── File " +
        "context & models ──)",
      "",
    ),
    "\n\n  ",
  );
  prov = prov.replace(
    new RegExp(
      "\\s*if \\(this\\.mcpManager\\._clien" +
        'ts\\.has\\("book-db"\\) && ' +
        "!tc\\.function\\.name\\.includes[\\s" +
        "\\S]*?\\}\\)\\.catch\\(\\(\\) => " +
        "\\{\\}\\);\\s*\\}",
      "",
    ),
    "",
  );
  prov = prov.replace(
    new RegExp(
      "\\s*const isSavableMode = " +
        "[\\s\\S]*?transResult\\.error\\);\\s*" +
        "\\}\\s*\\}",
      "",
    ),
    "",
  );
  prov = prov.replace(
    new RegExp(
      "\\s*\\} else if " +
        "\\(this\\._currentMode === " +
        '"book"\\) \\{[\\s\\S]*?(?=\\} else ' +
        "\\{)",
      "",
    ),
    "",
  );
  prov = prov.replace(
    new RegExp(
      "\\s*if \\(this\\._currentMode === " +
        '"book" && ' +
        "this\\.mcpManager\\._clients\\.has\\" +
        '("book-db"\\)\\) \\{[\\s\\S]*?catch ' +
        "\\(_\\) \\{\\}\\s*\\}",
      "",
    ),
    "",
  );
  let sftReplace =
    "  async _saveToSFTDatabase(assis" +
    "tantText) {\n    const text = " +
    "assistantText || " +
    "this._lastAssistantText;\n    if " +
    "(!text) { " +
    "vscode.window.showWarningMessage" +
    '("저장할 내용이 없습니다."); return; }\n   ' +
    " const projectRoot = " +
    "vscode.workspace.workspaceFolder" +
    "s?.[0]?.uri.fsPath || " +
    '"AgenticCoding";\n    const ' +
    "sftEntry = {\n      instruction: " +
    "this._history.length > 1 ? " +
    "this._history[this._history.leng" +
    'th - 2].content : "",\n      ' +
    "output: text,\n      metadata: { " +
    'source: "vscode_sidebar", ' +
    "project: " +
    "path.basename(projectRoot), " +
    "timestamp: new " +
    "Date().toISOString() }\n    };\n  " +
    '  this._logOp("sft_export", ' +
    "sftEntry);\n    " +
    "vscode.window.showInformationMes" +
    'sage("📝 저장 완료 (JSONL)");\n  }';
  prov = prov.replace(
    new RegExp(
      "\\s*async " +
        "_saveToSFTDatabase\\(assistantTex" +
        "t\\) \\{[\\s\\S]*?\\}\\s*(?=async " +
        "applyLastPatch\\(\\))",
      "",
    ),
    "\n\n" + sftReplace + "\n\n  ",
  );
  fs.writeFileSync("src/provider.js", prov);
  console.log("SUCCESS");
} catch (e) {
  console.error(e);
}
