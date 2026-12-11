// 정준 JSON: 객체 키를 재귀적으로 사전순(UTF-16 코드 단위) 정렬하고 공백 없이 직렬화한다.
// 문자열(키 포함)은 NFC로 정규화하고, 숫자는 안전한 정수만 허용한다.

export type CanonicalValue =
  | null
  | boolean
  | number
  | string
  | CanonicalValue[]
  | { [key: string]: CanonicalValue };

export function canonicalJson(value: unknown): string {
  return serialize(value, "$");
}

function serialize(value: unknown, path: string): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isSafeInteger(value)) throw new Error(`${path}: 정수만 허용합니다`);
      return JSON.stringify(value);
    case "string":
      return JSON.stringify(value.normalize("NFC"));
    case "object":
      break;
    default:
      throw new Error(`${path}: JSON으로 쓸 수 없는 값입니다 (${typeof value})`);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((v, i) => serialize(v, `${path}[${i}]`)).join(",") + "]";
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new Error(`${path}: 일반 객체만 허용합니다`);
  }
  const entries = Object.entries(value as Record<string, unknown>).map(
    ([k, v]) => [k.normalize("NFC"), v] as const,
  );
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (let i = 1; i < entries.length; i++) {
    if (entries[i][0] === entries[i - 1][0]) throw new Error(`${path}: NFC 정규화 후 키가 겹칩니다`);
  }
  return "{" + entries.map(([k, v]) => JSON.stringify(k) + ":" + serialize(v, `${path}.${k}`)).join(",") + "}";
}
