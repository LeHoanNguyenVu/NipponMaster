import axiosClient from './axiosClient';

export interface CalendarEvent {
  id: number;
  eventType: 'CLASS_SESSION' | 'ASSIGNMENT_DUE' | string;
  classroomId: number;
  classroomName: string;
  courseCode?: string | null;
  jlptLevel?: string | null;
  teacherId: number;
  teacherName: string;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  meetingRoomCode?: string | null;
  meetingUrl?: string | null;
  location?: string | null;
  recurrenceGroupId?: string | null;
  status: 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED' | string;
}

export interface CreateSchedulePayload {
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  meetingRoomCode?: string;
  meetingUrl?: string;
  location?: string;
  repeatDaysOfWeek?: number[];
  repeatWeeks?: number;
}

export interface UpdateSchedulePayload {
  title?: string;
  description?: string;
  startTime?: string;
  endTime?: string;
  meetingRoomCode?: string;
  meetingUrl?: string;
  location?: string;
  status?: string;
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export const calendarApi = {
  async getEvents(params: { from: string; to: string; classroomId?: number }): Promise<CalendarEvent[]> {
    const res = await axiosClient.get('/calendar/events', { params });
    return unwrap<CalendarEvent[]>(res) ?? [];
  },

  async createSchedules(classroomId: number, payload: CreateSchedulePayload): Promise<CalendarEvent[]> {
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/schedules`, payload);
    return unwrap<CalendarEvent[]>(res) ?? [];
  },

  async updateSchedule(scheduleId: number, payload: UpdateSchedulePayload): Promise<CalendarEvent> {
    const res = await axiosClient.put(`/teacher/schedules/${scheduleId}`, payload);
    return unwrap<CalendarEvent>(res);
  },

  async deleteSchedule(scheduleId: number, deleteSeries = false): Promise<void> {
    await axiosClient.delete(`/teacher/schedules/${scheduleId}`, {
      params: deleteSeries ? { deleteSeries: true } : undefined,
    });
  },
};
