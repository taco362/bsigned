// 테스트 벡터 파일을 다시 만든다: npm run vectors
// 프로토콜을 의도적으로 바꿨을 때만 실행한다(바뀌면 A와 다시 맞춰야 한다).
import { writeFileSync } from "node:fs";
import { buildVectors } from "../tests/protocol/vectors/build";

const path = "tests/protocol/vectors/appraisal-v1.json";
writeFileSync(path, JSON.stringify(buildVectors(), null, 2) + "\n", "utf8");
console.log(`테스트 벡터를 썼습니다: ${path}`);
