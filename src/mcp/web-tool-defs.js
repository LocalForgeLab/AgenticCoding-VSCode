"use strict";

module.exports = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the web using " +
        "DuckDuckGo. Returns real search " +
        "results with titles, URLs, and " +
        "snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query." },
          count: {
            type: "integer",
            description: "Number of results to return (default: 5, max: 10).",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description: "Fetch a URL and return its text content (HTML stripped).",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "URL to fetch." },
          max_chars: {
            type: "integer",
            description: "Max characters to return (default: 8000).",
          },
        },
        required: ["url"],
      },
    },
  },
];
