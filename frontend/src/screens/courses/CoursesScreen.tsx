import { useEffect, useState } from 'react';
import type { ScreenType } from '../../App';
import CoursesHub from './components/CoursesHub';
import CourseDetailView from './components/CourseDetailView';

function parseCourseIdFromHash(hash: string): number | null {
  const match = /^#\/courses\/(\d+)/i.exec(hash.trim());
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

interface CoursesScreenProps {
  onNavigate: (screen: ScreenType) => void;
}

export default function CoursesScreen({ onNavigate }: CoursesScreenProps) {
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(() =>
    parseCourseIdFromHash(window.location.hash)
  );

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash.toLowerCase().startsWith('#/courses')) {
        setSelectedCourseId(parseCourseIdFromHash(window.location.hash));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleOpenCourse = (id: number) => {
    setSelectedCourseId(id);
    const targetHash = `#/courses/${id}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  const handleBack = () => {
    setSelectedCourseId(null);
    if (window.location.hash !== '#/courses') {
      window.location.hash = '#/courses';
    }
  };

  if (selectedCourseId !== null) {
    return (
      <CourseDetailView
        key={selectedCourseId}
        courseId={selectedCourseId}
        onBack={handleBack}
        onNavigate={onNavigate}
      />
    );
  }

  return <CoursesHub onOpenCourse={handleOpenCourse} />;
}
