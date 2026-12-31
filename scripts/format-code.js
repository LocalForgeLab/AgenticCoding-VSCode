"use strict";

const fs = require("node:fs");
const path = require("node:path");
const parser = require("@babel/parser");
const generate = require("@babel/generator").default;
const traverse = require("@babel/traverse").default;
const prettier = require("prettier");
function filesIn(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(name) : [name];
  });
}
function stringParts(value) {
  const characters = Array.from(value);
  const parts = [];
  let offset = 0;
  while (offset < characters.length) {
    let end = Math.min(offset + 32, characters.length);
    if (end < characters.length) {
      const chunk = characters.slice(offset, end).join("");
      const boundary = Math.max(chunk.lastIndexOf(" "), chunk.lastIndexOf("/"));
      if (boundary >= 8) end = offset + boundary + 1;
    }
    parts.push({
      type: "StringLiteral",
      value: characters.slice(offset, end).join(""),
    });
    offset = end;
  }
  return parts.length ? parts : [{ type: "StringLiteral", value: "" }];
}
function concatenate(parts) {
  return parts.reduce((left, right) => ({
    type: "BinaryExpression",
    operator: "+",
    left,
    right,
  }));
}
function shortenLiterals(text) {
  const ast = parser.parse(text);
  traverse(ast, {
    BinaryExpression: {
      exit(expression) {
        const { operator, left, right } = expression.node;
        if (
          operator === "+" &&
          left.type === "StringLiteral" &&
          right.type === "StringLiteral"
        ) {
          expression.replaceWith({
            type: "StringLiteral",
            value: left.value + right.value,
          });
        }
      },
    },
  });
  traverse(ast, {
    StringLiteral(literal) {
      if (generate(literal.node).code.length <= 60) return;
      if (
        literal.parent.type === "ObjectProperty" &&
        literal.parent.key === literal.node
      )
        return;
      literal.replaceWith(concatenate(stringParts(literal.node.value)));
      literal.skip();
    },
    RegExpLiteral(literal) {
      if (generate(literal.node).code.length <= 60) return;
      literal.replaceWith({
        type: "NewExpression",
        callee: { type: "Identifier", name: "RegExp" },
        arguments: [
          concatenate(stringParts(literal.node.pattern)),
          { type: "StringLiteral", value: literal.node.flags },
        ],
      });
      literal.skip();
    },
    TemplateLiteral: {
      exit(literal) {
        if (literal.parent.type === "TaggedTemplateExpression") return;
        if (
          !generate(literal.node)
            .code.split(/\r?\n/)
            .some((line) => line.length > 60)
        )
          return;
        const parts = [];
        literal.node.quasis.forEach((quasi, index) => {
          parts.push(...stringParts(quasi.value.cooked));
          const expression = literal.node.expressions[index];
          if (!expression) return;
          parts.push({
            type: "TemplateLiteral",
            expressions: [expression],
            quasis: [false, true].map((tail) => ({
              type: "TemplateElement",
              tail,
              value: { raw: "", cooked: "" },
            })),
          });
        });
        literal.replaceWith(concatenate(parts));
        literal.skip();
      },
    },
  });
  for (const comment of ast.comments || []) {
    if (!comment.value.split(/\r?\n/).some((line) => line.length > 60)) {
      continue;
    }
    const lines = [];
    for (const original of comment.value.split(/\r?\n/)) {
      let line = "";
      for (const word of original.trim().split(/\s+/)) {
        if (line.length + word.length > 58) {
          lines.push(line);
          line = "";
        }
        line += (line ? " " : "") + word.slice(0, 58);
      }
      lines.push(line);
    }
    comment.type = "CommentBlock";
    comment.value = "\n" + lines.join("\n") + "\n";
  }
  return generate(ast).code;
}
async function main() {
  const files = ["src", "media", "test", "scripts"].flatMap(filesIn);
  files.push("cleaner.js", "eslint.config.cjs");
  for (const name of files.filter((file) =>
    /\.(js|cjs|css|html)$/.test(file),
  )) {
    if (!fs.existsSync(name)) continue;
    const text = fs.readFileSync(name, "utf8");
    const source = /\.(js|cjs)$/.test(name) ? shortenLiterals(text) : text;
    const formatted = await prettier.format(source, {
      filepath: name,
      printWidth: 80,
      tabWidth: 2,
      objectWrap: "collapse",
      htmlWhitespaceSensitivity: "strict",
    });
    fs.writeFileSync(name, formatted);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
