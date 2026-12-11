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
  return (res?.data?.data ?? res?.data) as T;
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
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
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
