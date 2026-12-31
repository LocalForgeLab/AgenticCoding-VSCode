/**
 * FunctionGemma-270M Helper Agent - Standalone CLI Tester
 * VS Code 없이 터미널에서 보조 에이전트 기능을 단독 실행합니다.
 */

const { FunctionGemmaHelper } = require("./function-gemma");

// 간단한 가짜 설정 제공 (터미널 실행용)
const mockConfig = {
  helperBaseUrl: "http://127.0.0.1:8005/v1",
  helperModel: "functiongemma-270m",
  helperApiKey: "",
};
const helper = new FunctionGemmaHelper((key) => mockConfig[key]);
async function runTest() {
  const args = process.argv.slice(2);
  const mode = args[0]; // 'classify', 'rewrite', 'compress'
  const text = args.slice(1).join(" ");
  if (!mode || !text) {
    console.log("\n[ 사용법 ]");
    console.log('node src/helper-agent/cli.js classify "이 코드 좀 분석해줘"');
    console.log(
      'node src/helper-agent/cli.js rewrite "파일 시스템 관련 함수 찾아줘"',
    );
    console.log('node src/helper-agent/cli.js compress "(긴 텍스트...)"');
    return;
  }
  console.log(`\n--- [270M Helper Agent 실행] ---`);
  console.log(`입력: "${text}"`);
  console.log(`작업: ${mode}`);
  console.log(`-------------------------------\n`);
  try {
    let result;
    if (mode === "classify") {
      result = await helper.classifyIntent(text);
      console.log(`결과 (의도 분류): [ ${result.toUpperCase()} ]`);
    } else if (mode === "rewrite") {
      result = await helper.rewriteQuery(text);
      console.log(`결과 (쿼리 재작성):\n${result}`);
    } else if (mode === "compress") {
      result = await helper.compressContext(text);
      console.log(`결과 (컨텍스트 요약):\n${result}`);
    } else {
      console.log("알 수 없는 모드입니다.");
    }
  } catch (e) {
    console.error("오류 발생:", e.message);
    console.log("\n※ 8005 포트에 FunctionGemma 서버가 켜져 있는지 확인하세요.");
  }
}
runTest();
