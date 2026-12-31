// Image drag & drop and paste handling for chat webview
window.initChatImageDrop = function (draftEl, inputContainer, vscode) {
  const MAX_DIM = 1920;
  const MAX_DIRECT_BYTES = 800 * 1024;

  function compressDataUrl(dataUrl, rawSize, cb) {
    if (rawSize <= MAX_DIRECT_BYTES && dataUrl.startsWith("data:image/jpeg")) {
      cb(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = function () {
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (rawSize <= MAX_DIRECT_BYTES && w <= MAX_DIM && h <= MAX_DIM) {
        cb(dataUrl);
        return;
      }
      if (w > MAX_DIM || h > MAX_DIM) {
        const scale = MAX_DIM / Math.max(w, h);
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      cb(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = function () {
      cb(dataUrl);
    };
    img.src = dataUrl;
  }

  function handleFiles(files) {
    if (!files || !files.length) return false;
    let handled = false;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImg =
        (file.type && file.type.startsWith("image/")) ||
        /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || "");
      if (isImg) {
        handled = true;
        const reader = new FileReader();
        reader.onload = function (e) {
          compressDataUrl(e.target.result, file.size || 0, function (outUrl) {
            vscode.postMessage({
              type: "attachImage",
              dataUrl: outUrl,
            });
          });
        };
        reader.readAsDataURL(file);
      }
    }
    return handled;
  }

  function onPaste(e) {
    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) return;
    const items = clipboardData.items;
    if (items && items.length) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file && handleFiles([file])) {
            e.preventDefault();
            return;
          }
        }
      }
    }
    const files = clipboardData.files;
    if (files && files.length && handleFiles(files)) {
      e.preventDefault();
    }
  }

  const dropZone = inputContainer || draftEl;
  if (!dropZone) return;

  ["dragenter", "dragover"].forEach((name) => {
    dropZone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.style.borderColor = "var(--vscode-focusBorder)";
    });
  });

  ["dragleave", "drop"].forEach((name) => {
    dropZone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.style.borderColor = "";
    });
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropZone.style.borderColor = "";
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length) {
      handleFiles(dt.files);
    }
  });

  if (draftEl) {
    draftEl.addEventListener("paste", (e) => {
      e.stopPropagation();
      onPaste(e);
    });
  }
  document.addEventListener("paste", onPaste);
};
