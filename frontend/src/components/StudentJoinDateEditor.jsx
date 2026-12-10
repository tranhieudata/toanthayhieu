import { useEffect, useRef, useState } from 'react';
import { FiX } from 'react-icons/fi';
import api from '../api/axios';

export default function StudentJoinDateEditor({ student, preferredClassId, onClose, onSaved }) {
  const dialog = useRef(null);
  const classes = student.classJoinDates;
  const initialClass = classes.find(group => group.classId === preferredClassId) || classes[0];
  const [classId, setClassId] = useState(initialClass.classId);
  const [joinedOn, setJoinedOn] = useState(initialClass.joinedOn);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (saving || !joinedOn) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/classes/${classId}/students/${student._id}/joined-on`, { joinedOn });
      onSaved({ studentId: student._id, classId, joinedOn: data.joinedOn });
    } catch (err) {
      setError(err.response?.data?.message || 'Không lưu được ngày nhập học.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="student-join-date-title" className="card m-auto w-11/12 max-w-md p-0 text-gray-900 shadow-xl backdrop:bg-slate-900/60"
      onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
      <div className="flex items-center justify-between gap-3 border-b p-4">
        <h2 id="student-join-date-title" className="font-semibold">Sửa ngày nhập học</h2>
        <button type="button" disabled={saving} onClick={onClose} aria-label="Đóng" className="rounded p-2 hover:bg-gray-100"><FiX /></button>
      </div>
      <form onSubmit={save} className="space-y-4 p-4">
        <p className="text-sm font-medium">{student.name}</p>
        <label className="block space-y-1 text-sm">
          <span>Lớp học</span>
          <select className="input-field" value={classId} disabled={saving} onChange={event => {
            const group = classes.find(item => item.classId === event.target.value);
            setClassId(group.classId);
            setJoinedOn(group.joinedOn);
            setError('');
          }}>
            {classes.map(group => <option key={group.classId} value={group.classId}>{group.className}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span>Ngày nhập học</span>
          <input type="date" className="input-field" required disabled={saving} value={joinedOn} onChange={event => setJoinedOn(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="btn-secondary">Hủy</button>
          <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </dialog>
  );
}
