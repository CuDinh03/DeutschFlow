import type { MyClassroom } from './studentClassesApi'

export interface ClassAssignmentsSummary {
  totalPending: number
  classCount: number
  primaryClass: MyClassroom
}

/** Hàm thuần chọn lớp cần ưu tiên hiển thị trên màn Hôm nay (BF-09). */
export function summarizePendingClasses(classes: MyClassroom[]): ClassAssignmentsSummary | null {
  if (!classes || classes.length === 0) return null
  const sorted = [...classes].sort((a, b) => (b.pendingCount ?? 0) - (a.pendingCount ?? 0))
  const totalPending = classes.reduce((sum, c) => sum + Math.max(0, c.pendingCount ?? 0), 0)
  return {
    totalPending,
    classCount: classes.length,
    primaryClass: sorted[0],
  }
}
