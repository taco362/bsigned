// 화면에 쓰는 상태 이름. 상태는 색만으로 구분하지 않고 이 글자를 함께 보여준다.
export const KEY_STATUS_LABELS = { pending: "승인 대기", approved: "승인됨", revoked: "폐기" } as const;
export const REQUEST_STATUS_LABELS = { open: "감정 진행 중", issued: "인증서 발급됨", cancelled: "취소됨" } as const;

export function formatDateTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "-";
}
