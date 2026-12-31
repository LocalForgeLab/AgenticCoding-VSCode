window.renderToolApproval = function (msg, vscode, messagesEl) {
  if (msg.type === "toolApprovalResult") {
    const widget = document.getElementById("approval-" + msg.queueId);
    if (widget) widget.textContent = msg.approved ? "Allowed" : "Denied";
    return;
  }
  const widget = document.createElement("div");
  widget.className = "approval-widget";
  widget.id = "approval-" + msg.queueId;
  const header = document.createElement("div");
  header.className = "approval-header";
  header.textContent = "Allow tool: " + msg.tool;
  const args = document.createElement("pre");
  args.className = "approval-args";
  args.textContent = JSON.stringify(msg.args, null, 2);
  const buttons = document.createElement("div");
  buttons.className = "approval-btns";
  for (const [label, approved] of [
    ["Allow", true],
    ["Deny", false],
  ]) {
    const button = document.createElement("button");
    button.className = approved ? "btn-permit" : "btn-deny";
    button.textContent = label;
    button.onclick = () => {
      for (const child of buttons.children) child.disabled = true;
      vscode.postMessage({
        type: "toolApproval",
        queueId: msg.queueId,
        approved,
      });
    };
    buttons.appendChild(button);
  }
  widget.append(header, args, buttons);
  messagesEl.appendChild(widget);
  messagesEl.scrollTop = messagesEl.scrollHeight;
};
