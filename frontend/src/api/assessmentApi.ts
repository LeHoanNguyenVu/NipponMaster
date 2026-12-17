import axiosClient from './axiosClient';

export interface QuizQuestionInput {
  questionText: string;
  options: string[];
  correctOptionIdx: number;
  explanation?: string;
  points?: number;
}

export interface CreateQuizPayload {
  title: string;
  description?: string;
  timeLimitMinutes?: number;
  maxAttempts?: number;
  passScore?: number;
  dueAt?: string | null;
  showAnswersAfterSubmit?: boolean;
  visible?: boolean;
  questions: QuizQuestionInput[];
}

export interface QuizQuestionDto {
  id: number;
  questionText: string;
  options: string[];
  correctOptionIdx: number | null;
  explanation: string | null;
  points: number;
  sortOrder: number;
}

export interface QuizQuestionFeedbackDto {
  questionId: number;
  selectedOptionIdx: number | null;
  correctOptionIdx: number;
  correct: boolean;
  earnedPoints: number;
  maxPoints: number;
  explanation: string | null;
}

export interface QuizAttemptDto {
  id: number;
  quizId: number;
  studentId: number;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  startedAt: string | null;
  submittedAt: string;
  feedback: QuizQuestionFeedbackDto[];
}

export interface QuizDetailDto {
  id: number;
  classroomId: number;
  courseItemId: number | null;
  title: string;
  description: string | null;
  timeLimitMinutes: number;
  maxAttempts: number;
  passScore: number;
  dueAt: string | null;
  showAnswersAfterSubmit: boolean;
  canManage: boolean;
  attemptsUsed: number;
  canAttempt: boolean;
  questions: QuizQuestionDto[];
  myAttempts: QuizAttemptDto[];
}

export type AssignmentSubmissionType = 'TEXT' | 'FILE' | 'AUDIO' | 'BOTH';

export interface CreateAssignmentPayload {
  title: string;
  instructions?: string;
  submissionType: AssignmentSubmissionType;
  maxScore?: number;
  dueAt?: string | null;
  allowLate?: boolean;
  visible?: boolean;
}

export interface SubmissionDto {
  id: number | null;
  assignmentId: number;
  studentId: number;
  studentName: string;
  studentEmail: string | null;
  studentAvatarUrl: string | null;
  textAnswer: string | null;
  fileUrl: string | null;
  fileName: string | null;
  fileExt: string | null;
  status: 'NOT_SUBMITTED' | 'SUBMITTED' | 'LATE' | 'GRADED';
  score: number | null;
  teacherFeedback: string | null;
  submittedAt: string | null;
  gradedAt: string | null;
}

export interface AssignmentDetailDto {
  id: number;
  classroomId: number;
  courseItemId: number | null;
  title: string;
  instructions: string | null;
  submissionType: AssignmentSubmissionType;
  maxScore: number;
  dueAt: string | null;
  allowLate: boolean;
  canManage: boolean;
  mySubmission: SubmissionDto | null;
  totalStudents: number;
  submittedCount: number;
  gradedCount: number;
}

export interface GradeColumnDto {
  key: string;
  kind: 'QUIZ' | 'ASSIGNMENT';
  entityId: number;
  title: string;
  maxScore: number;
  dueAt: string | null;
}

export interface StudentGradeItemDto {
  key: string;
  kind: 'QUIZ' | 'ASSIGNMENT';
  entityId: number;
  title: string;
  status: string;
  score: number | null;
  maxScore: number;
  percent: number | null;
  teacherFeedback: string | null;
  submittedAt: string | null;
  dueAt: string | null;
}

export interface GradeMatrixRowDto {
  studentId: number;
  studentName: string;
  studentEmail: string | null;
  studentAvatarUrl: string | null;
  scores: Record<string, number | null>;
  statuses: Record<string, string>;
  averagePercent: number | null;
  completionPercent: number;
  attendedSessions: number;
}

export interface CourseGradesDto {
  classroomId: number;
  classroomName: string;
  isTeacherView: boolean;
  columns: GradeColumnDto[];
  myItems: StudentGradeItemDto[];
  myAveragePercent: number | null;
  myCompletionPercent: number;
  myAttendedSessions: number;
  rows: GradeMatrixRowDto[];
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export const assessmentApi = {
  async createQuiz(classroomId: number, sectionId: number, payload: CreateQuizPayload): Promise<QuizDetailDto> {
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/sections/${sectionId}/quizzes`, payload);
    return unwrap<QuizDetailDto>(res);
  },

  async getQuiz(quizId: number): Promise<QuizDetailDto> {
    const res = await axiosClient.get(`/courses/quizzes/${quizId}`);
    return unwrap<QuizDetailDto>(res);
  },

  async submitQuiz(quizId: number, answers: Record<number, number>, startedAt?: string): Promise<QuizAttemptDto> {
    const res = await axiosClient.post(`/courses/quizzes/${quizId}/submit`, { answers, startedAt });
    return unwrap<QuizAttemptDto>(res);
  },

  async createAssignment(
    classroomId: number,
    sectionId: number,
    payload: CreateAssignmentPayload
  ): Promise<AssignmentDetailDto> {
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/sections/${sectionId}/assignments`, payload);
    return unwrap<AssignmentDetailDto>(res);
  },

  async getAssignment(assignmentId: number): Promise<AssignmentDetailDto> {
    const res = await axiosClient.get(`/courses/assignments/${assignmentId}`);
    return unwrap<AssignmentDetailDto>(res);
  },

  async submitAssignment(
    assignmentId: number,
    textAnswer?: string,
    file?: File | null
  ): Promise<SubmissionDto> {
    const form = new FormData();
    if (textAnswer !== undefined && textAnswer !== null) {
      form.append('textAnswer', textAnswer);
    }
    if (file) {
      form.append('file', file);
    }
    const res = await axiosClient.post(`/courses/assignments/${assignmentId}/submit`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap<SubmissionDto>(res);
  },

  async listSubmissions(assignmentId: number): Promise<SubmissionDto[]> {
    const res = await axiosClient.get(`/teacher/assignments/${assignmentId}/submissions`);
    return unwrap<SubmissionDto[]>(res) ?? [];
  },

  async gradeSubmission(submissionId: number, score: number, teacherFeedback?: string): Promise<SubmissionDto> {
    const res = await axiosClient.put(`/teacher/submissions/${submissionId}/grade`, {
      score,
      teacherFeedback,
    });
    return unwrap<SubmissionDto>(res);
  },

  async getCourseGrades(classroomId: number): Promise<CourseGradesDto> {
    const res = await axiosClient.get(`/courses/${classroomId}/grades`);
    return unwrap<CourseGradesDto>(res);
  },

  async downloadGradesCsv(classroomId: number): Promise<void> {
    const res = await axiosClient.get(`/teacher/courses/${classroomId}/grades/export`, {
      responseType: 'blob',
    });
    const blob = res instanceof Blob ? res : new Blob([res as any], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bang-diem-lop-${classroomId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
