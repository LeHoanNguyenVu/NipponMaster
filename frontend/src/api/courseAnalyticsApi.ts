import axiosClient from './axiosClient';

export interface StudentAnalyticsRow {
  studentId: number;
  studentName: string;
  studentEmail: string | null;
  studentAvatarUrl: string | null;
  completedItems: number;
  totalItems: number;
  completionPercent: number;
  averageScorePercent: number | null;
  attendedSessions: number;
  totalSessions: number;
  attendancePercent: number;
  missedSessions: number;
  atRisk: boolean;
  riskReasons: string[];
}

export interface CourseAnalyticsData {
  classroomId: number;
  classroomName: string;
  totalStudents: number;
  totalSessions: number;
  averageCompletionPercent: number;
  averageScorePercent: number | null;
  averageAttendancePercent: number;
  atRiskCount: number;
  students: StudentAnalyticsRow[];
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export const courseAnalyticsApi = {
  async getCourseAnalytics(classroomId: number): Promise<CourseAnalyticsData> {
    const res = await axiosClient.get(`/teacher/courses/${classroomId}/analytics`);
    return unwrap<CourseAnalyticsData>(res);
  },

  async remindStudent(classroomId: number, studentId: number, message?: string): Promise<void> {
    await axiosClient.post(`/teacher/courses/${classroomId}/students/${studentId}/remind`, {
      message: message || undefined,
    });
  },

  async downloadAnalyticsCsv(classroomId: number): Promise<void> {
    const res = await axiosClient.get(`/teacher/courses/${classroomId}/analytics/export`, {
      responseType: 'blob',
    });
    const blob = res instanceof Blob ? res : new Blob([res as any], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chuyen-can-at-risk-lop-${classroomId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
