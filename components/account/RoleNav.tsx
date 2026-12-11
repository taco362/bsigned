import Link from "next/link";
import { hasRole } from "@/lib/domain/auth";
import { getSession } from "@/lib/server/auth";

/** 역할별 메뉴. 편의 기능일 뿐이며 권한은 각 화면·API가 서버에서 다시 확인한다 */
export async function RoleNav() {
  const session = await getSession();
  if (!session) return null;
  return (
    <nav className="flex gap-4 text-sm font-medium">
      {hasRole(session, "appraiser") && <Link href="/keys">키 관리</Link>}
      {hasRole(session, "appraisal-admin") && <Link href="/admin">감정 관리</Link>}
    </nav>
  );
}
