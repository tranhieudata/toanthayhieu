export function currentYear(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(date));
}

export function lessonExamLevel(levels, courseLevel, selectedGrade) {
  const linked = levels.find(level => level._id === (courseLevel?._id || courseLevel));
  if (!selectedGrade || gradeNumber(linked) === selectedGrade) return linked;
  return levels.find(level => level.isActive !== false && gradeNumber(level) === selectedGrade) || linked;
}
export function gradeFromBirthYear(birthYear, date = new Date()) {
  if (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > currentYear(date)) return null;
  const grade = currentYear(date) - birthYear - 5;
  return grade >= 1 && grade <= 12 ? grade : null;
}

export function gradeNumber(level) {
  if (Number.isInteger(level?.grade) && level.grade >= 1 && level.grade <= 12) return level.grade;
  const match = String(level?.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().match(/^(?:(?:lop|khoi)\s*)?(\d{1,2})(?:\s|$)/i);
  const grade = match ? Number(match[1]) : null;
  return grade >= 1 && grade <= 12 ? grade : null;
}
