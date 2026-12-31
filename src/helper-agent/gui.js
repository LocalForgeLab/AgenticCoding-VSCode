const BASE_URL = "http://127.0.0.1:8005/v1";
async function checkStatus() {
  try {
    const res = await fetch(`${BASE_URL}/models`);
    if (res.ok) {
      document.getElementById("status-bar").innerText =
        "ONLINE: FunctionGemma-270M (8005)";
      document.getElementById("status-bar").className = "status online";
    }
  } catch (e) {
    document.getElementById("status-bar").innerText =
      "OFFLINE: Server not running on 8005";
    document.getElementById("status-bar").className = "status offline";
  }
}
async function process() {
  const mode = document.getElementById("mode-select").value;
  const text = document.getElementById("input-text").value;
  const resBox = document.getElementById("result");
  if (!text) return;
  resBox.innerText = "Processing...";
  let prompt = "";
  if (mode === "classify") {
    prompt =
      "Classify into ASK, DESIGN, or " +
      'AGENT. Output only one word:\n"' +
      `${text}` +
      '"';
  } else if (mode === "rewrite") {
    prompt = `Rewrite for code search:\n"${text}"`;
  } else {
    prompt = `Summarize into concise notes:\n"${text}"`;
  }
  try {
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "functiongemma-270m",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        max_tokens: 512,
      }),
    });
    const data = await response.json();
    resBox.innerText = data.choices[0].message.content.trim();
  } catch (e) {
    resBox.innerText = "Error: " + e.message;
  }
}
setInterval(checkStatus, 3000);
checkStatus();
