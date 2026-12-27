export const LESSON_SECTIONS = [
  { key: 'algebra', label: 'Đại số' },
  { key: 'geometry', label: 'Hình học' },
];

export const lessonSectionKey = lesson => lesson?.section === 'geometry' ? 'geometry' : 'algebra';

export function lessonSections(lessons = []) {
  return LESSON_SECTIONS.map(section => ({
    ...section, lessons: lessons.filter(lesson => lessonSectionKey(lesson) === section.key),
  }));
}
