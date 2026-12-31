"use strict";

module.exports = [
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Read the content of a file from " +
        "the local file system. Any " +
        "drive or path is accessible " +
        "(e.g. C:\\, D:\\, /home/...).",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Absolute path (e.g. " +
              "D:\\folder\\file.txt, " +
              "C:\\Users\\...) or relative path " +
              "from workspace root.",
          },
          encoding: {
            type: "string",
            description: "File encoding (default: utf8).",
            default: "utf8",
          },
          offset: {
            type: "integer",
            description:
              "Start line number (1-based). " +
              "Use with limit for large files.",
          },
          limit: { type: "integer", description: "Number of lines to read." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_dir",
      description:
        "List contents of a directory. " +
        "Any drive or path is accessible " +
        "(e.g. D:\\, C:\\Users\\...).",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Absolute path to any directory " +
              "(e.g. D:\\, C:\\project\\src) or " +
              "relative path from workspace.",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description:
        "Write or create a file with " +
        "specific content. Any writable " +
        "path is allowed.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Absolute path (e.g. " +
              "D:\\folder\\file.txt) or relative " +
              "path from workspace root.",
          },
          content: {
            type: "string",
            description: "The content to write to the file.",
          },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_terminal",
      description:
        "Execute a terminal command and " + "return stdout/stderr output.",
      parameters: {
        type: "object",
        properties: {
          command: {
            type: "string",
            description: "The shell command to execute.",
          },
          cwd: {
            type: "string",
            description:
              "Working directory (optional, defaults to workspace root).",
          },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Replace an exact string in a " +
        "file with new content (targeted " +
        "edit, not full rewrite).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path to the file." },
          old_string: {
            type: "string",
            description: "Exact string to find and replace.",
          },
          new_string: {
            type: "string",
            description: "String to replace it with.",
          },
        },
        required: ["path", "old_string", "new_string"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "grep_files",
      description:
        "Search file contents for a text " +
        "or regex pattern. Returns " +
        "matching lines in file:line " +
        "format. Can search any " +
        "directory including D:\\, " +
        "C:\\Users\\...",
      parameters: {
        type: "object",
        properties: {
          pattern: {
            type: "string",
            description: "Text or regex pattern to search for.",
          },
          path: {
            type: "string",
            description:
              "Absolute path to search in " +
              "(e.g. D:\\project, " +
              "C:\\Users\\user\\...) or relative " +
              "from workspace. Defaults to " +
              "workspace root.",
          },
          glob: {
            type: "string",
            description: "File filter glob, e.g. '*.py' or '**/*.ts'.",
          },
        },
        required: ["pattern"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "glob_files",
      description:
        "Find files matching a glob " +
        "pattern. Can search any " +
        "directory including D:\\, " +
        "C:\\Users\\...",
      parameters: {
        type: "object",
        properties: {
          pattern: {
            type: "string",
            description: "Glob pattern, e.g. 'src/**/*.py' or '*.json'.",
          },
          path: {
            type: "string",
            description:
              "Absolute path to base directory " +
              "(e.g. D:\\, C:\\Users\\user\\...) " +
              "or relative from workspace. " +
              "Defaults to workspace root.",
          },
        },
        required: ["pattern"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "record_task",
      description:
        "Save a structured task completion record in the " +
        "workspace's '작업기록' folder according to coding rules.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Short title of the task (e.g. '버그_수정').",
          },
          overview: {
            type: "string",
            description: "Summary of what was done.",
          },
          background: {
            type: "string",
            description: "Why the task was needed.",
          },
          files: {
            type: "array",
            items: { type: "string" },
            description: "List of modified files and descriptions.",
          },
          results: {
            type: "string",
            description: "Test/verification results.",
          },
        },
        required: ["title", "overview", "files"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_workspace_errors",
      description:
        "Retrieve compilation, type, or lint errors reported by " +
        "VS Code languages diagnostics without running terminal commands.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Optional file path filter to check errors for a " +
              "specific file only.",
          },
          warnings: {
            type: "boolean",
            description:
              "Include warnings alongside errors (default: false).",
          },
          limit: {
            type: "integer",
            description:
              "Maximum number of problems to report (default: 20).",
          },
        },
      },
    },
  },
];
