// 화면에 쓰는 상태 이름. 상태는 색만으로 구분하지 않고 이 글자를 함께 보여준다.
export const KEY_STATUS_LABELS = { pending: "승인 대기", approved: "승인됨", revoked: "폐기" } as const;
/** 상태 글자색 (글자와 함께 쓴다) */
export const KEY_STATUS_TONE = { pending: "text-ink-soft", approved: "text-ok", revoked: "text-danger" } as const;
export const REQUEST_STATUS_LABELS = { open: "감정 진행 중", issued: "인증서 발급됨", cancelled: "취소됨" } as const;

/** 인증서 화면에 항상 보이는 고지 문구 (지시문 B5) */
export const CERTIFICATE_NOTICE =
  "이 인증서는 감정 결과의 출처와 무결성을 보장하며, 실물 LP의 진품 여부 자체를 암호학적으로 보장하지 않습니다.";

export function formatDateTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "-";
}
