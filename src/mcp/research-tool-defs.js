"use strict";

module.exports = [
  {
    type: "function",
    function: {
      name: "search_github",
      description: "Search GitHub repositories, code, or issues.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query." },
          type: {
            type: "string",
            description:
              "Search type: 'repositories' (default), 'code', 'issues'.",
          },
          count: {
            type: "integer",
            description: "Number of results (default: 5, max: 10).",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_stackoverflow",
      description: "Search Stack Overflow for programming Q&A.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search query or error message.",
          },
          count: {
            type: "integer",
            description: "Number of results (default: 5, max: 10).",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_package",
      description: "Search npm or PyPI for packages.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Package name or description.",
          },
          registry: {
            type: "string",
            description: "Registry to search: 'npm' (default) or 'pypi'.",
          },
        },
        required: ["query"],
      },
    },
  },
];
