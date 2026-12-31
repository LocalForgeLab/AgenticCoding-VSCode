"use strict";

const CHECKPOINT = Symbol("contextCheckpoint");

function contextSize(messages, tools) {
  return JSON.stringify({ messages, tools }, (key, value) => {
    if (key === "image_url" && typeof value?.url === "string") {
      return { url: "x".repeat(8192) };
    }
    return value;
  }).length;
}

function compactContext(
  messages,
  tools,
  maxChars,
  task = messages.findLast((message) => message.role === "user"),
  strict = true,
) {
  const originalSize = contextSize(messages, tools);
  let removed = 0;
  const completed = [];
  while (contextSize(messages, tools) > maxChars) {
    const taskIndex = messages.indexOf(task);
    const start = messages.findIndex(
      (message, index) =>
        index < taskIndex && !["system", "developer"].includes(message.role),
    );
    if (start < 0) {
      const earlier = messages.findIndex(
        (message, index) =>
          index > taskIndex &&
          message.role === "assistant" &&
          !message.tool_calls?.length &&
          messages.slice(index + 1).some((later) => later.role === "assistant"),
      );
      if (earlier < 0) break;
      messages.splice(earlier, 1);
      removed++;
      continue;
    }
    let end = start + 1;
    while (
      end < taskIndex &&
      !["user", "system", "developer"].includes(messages[end].role)
    )
      end++;
    removed += end - start;
    messages.splice(start, end - start);
  }
  while (contextSize(messages, tools) > maxChars) {
    const userIndex = messages.indexOf(task);
    const start = messages.findIndex(
      (message, index) =>
        index > userIndex &&
        message.role === "assistant" &&
        message.tool_calls?.length,
    );
    if (start < 0) break;
    const calls = messages[start].tool_calls;
    let end = start + 1;
    const results = new Set();
    while (messages[end]?.role === "tool") {
      results.add(messages[end].tool_call_id);
      end++;
    }
    if (!calls.every((call) => results.has(call.id))) break;
    const later = messages
      .slice(end)
      .some(
        (message) => message.role === "assistant" && message.tool_calls?.length,
      );
    if (!later) break;
    for (const call of calls) {
      let filename = "";
      try {
        const args = JSON.parse(call.function.arguments || "{}");
        filename = String(args.path || args.file_path || "").slice(0, 120);
      } catch {}
      completed.push(call.function.name + (filename ? ": " + filename : ""));
    }
    removed += end - start;
    messages.splice(start, end - start);
  }
  if (removed) {
    const previous = messages.find((message) => message[CHECKPOINT]);
    const checkpoint = {
      role: "system",
      content:
        "Earlier context was omitted. Tools may have changed files. " +
        "Inspect current files before repeating any side effects." +
        (completed.length
          ? " Completed tools: " + [...new Set(completed)].slice(-6).join("; ")
          : ""),
    };
    checkpoint[CHECKPOINT] = true;
    if (!previous) {
      const first = messages[0];
      if (first?.role === "system" && typeof first.content === "string") {
        const merged = {
          ...first,
          content: first.content + "\n\n" + checkpoint.content,
        };
        if (contextSize([merged, ...messages.slice(1)], tools) <= maxChars) {
          first.content = merged.content;
          first[CHECKPOINT] = true;
        }
      } else if (contextSize([checkpoint, ...messages], tools) <= maxChars) {
        messages.unshift(checkpoint);
      }
    }
  }
  const size = contextSize(messages, tools);
  if (size > maxChars && strict) {
    throw new Error(
      "Context cannot fit without cutting the current task, instructions " +
        "or active tool arguments. Narrow attached context or start a new " +
        "chat with a task checkpoint. No oversized request was sent.",
    );
  }
  return { removed, originalSize, size };
}

module.exports = { compactContext, contextSize };
