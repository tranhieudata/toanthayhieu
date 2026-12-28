import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Quill from 'quill';
import katex from 'katex';
import api, { getUploadUrl } from '../api/axios';
import { IMAGE_TYPES, insertUploadedImages, replaceImage } from '../utils/editorImages';
import { stickToolbar } from '../utils/stickyToolbar';
import ImageToolbox from './ImageToolbox';
import '../styles/image-toolbox.css';
import 'quill/dist/quill.snow.css';
import 'katex/dist/katex.min.css';

// The drawing engine is loaded only when someone opens it.
const GeometryDialog = lazy(() => import('./GeometryDialog'));

// Quill formula module requires window.katex
if (typeof window !== 'undefined') window.katex = katex;

// Register alignment module
const Align = Quill.import('formats/align');
Align.whitelist = ['', 'center', 'right', 'justify'];
Quill.register(Align, true);

// Figures drawn from a statement remember it, so they can be reopened and changed.
const BaseImage = Quill.import('formats/image');
class EditorImage extends BaseImage {
  static formats(node) {
    const geometry = node.getAttribute('data-geometry');
    return { ...super.formats(node), ...(geometry && { geometry }) };
  }
  format(name, value) {
    if (name !== 'geometry') super.format(name, value);
    else if (value) this.domNode.setAttribute('data-geometry', value);
    else this.domNode.removeAttribute('data-geometry');
  }
}
Quill.register(EditorImage, true);

function readGeometry(value) {
  try { const saved = JSON.parse(decodeURIComponent(value)); return typeof saved?.text === 'string' ? saved : null; } catch { return null; }
}

function preserveTableCell(_cell, delta) {
  const lastInsert = delta.ops.at(-1)?.insert;
  // Quill's clipboard can omit the cell boundary for headers and empty cells.
  return typeof lastInsert === 'string' && lastInsert.endsWith('\n') ? delta : delta.insert('\n');
}

export default function RichTextEditor({ value, onChange, onUploadingChange, allowTables = false, placeholder = 'Nhập nội dung...' }) {
  const containerRef = useRef(null);
  const quillRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const selectedImageRef = useRef(null);
  const wrapperRef = useRef(null);
  const imagesRef = useRef(null);
  const [geometry, setGeometry] = useState(null);
  const documentVersionRef = useRef(0);
  const [image, setImage] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    onUploadingChange?.(uploading > 0);
  }, [uploading, onUploadingChange]);

  useEffect(() => () => onUploadingChange?.(false), [onUploadingChange]);

  const selectImage = node => {
    selectedImageRef.current = node;
    if (!node) return setImage(null);
    const quill = quillRef.current;
    const index = quill.getIndex(Quill.find(node));
    setImage({
      width: node.getAttribute('width') || '',
      displayWidth: Math.round(node.getBoundingClientRect().width),
      alt: node.getAttribute('alt') || '',
      align: quill.getFormat(index, 1).align || '',
      geometry: node.getAttribute('data-geometry') || '',
    });
  };

  const withImage = action => {
    const quill = quillRef.current;
    const node = selectedImageRef.current;
    if (!quill || !node || !quill.root.contains(node)) return;
    action(quill, quill.getIndex(Quill.find(node)), node);
    selectImage(quill.root.contains(node) ? node : null);
  };

  const resizeImage = width => withImage((quill, index) => {
    quill.formatText(index, 1, { width, height: false }, 'user');
  });

  const addTextLine = before => {
    withImage((quill, index) => {
      const [line, offset] = quill.getLine(index);
      const at = before ? index - offset : index - offset + line.length() - 1;
      quill.insertText(at, '\n', 'user');
      quill.setSelection(before ? at : at + 1, 0, 'user');
    });
    selectImage(null);
  };

  const pickReplacement = () => {
    const node = selectedImageRef.current, input = document.createElement('input');
    input.type = 'file';
    input.accept = IMAGE_TYPES.join(',');
    input.onchange = () => { if (input.files?.[0]) imagesRef.current?.replace(node, input.files[0], { geometry: false }).catch(() => {}); };
    input.click();
  };

  const saveGeometry = ({ file, width, alt, geometry: data }) => geometry.node
    ? imagesRef.current.replace(geometry.node, file, { alt, geometry: data })
    : imagesRef.current.insert(geometry.range, [file], { width, alt, geometry: data });

  // Clicking anywhere outside the editor puts the toolbox away.
  useEffect(() => {
    if (!image) return undefined;
    const leave = event => { if (!wrapperRef.current?.contains(event.target) && !event.target.closest?.('dialog')) selectImage(null); };
    document.addEventListener('pointerdown', leave);
    return () => document.removeEventListener('pointerdown', leave);
  }, [Boolean(image)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Luôn giữ onChangeRef trỏ đến hàm onChange mới nhất (tránh stale closure)
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!containerRef.current) return;

    // Xóa nội dung cũ (quan trọng để React Strict Mode hoạt động đúng)
    containerRef.current.innerHTML = '';

    let quill;
    const uploadOne = async file => {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/upload/image', formData);
      return getUploadUrl(data.url);
    };
    const whileUploading = async work => {
      const version = documentVersionRef.current;
      const isActive = () => quillRef.current === quill && documentVersionRef.current === version;
      setUploading(count => count + 1);
      setUploadError('');
      try {
        await work(isActive);
      } catch (error) {
        if (isActive()) setUploadError(error.response?.data?.message || error.message || 'Không tải được ảnh. Vui lòng thử lại.');
        throw error;
      } finally {
        if (quillRef.current === quill) setUploading(count => Math.max(0, count - 1));
      }
    };
    const insertImages = (range, files, attributes) => whileUploading(isActive => insertUploadedImages(quill, range, files, uploadOne, isActive, attributes));
    const uploadImages = (range, files) => insertImages(range, files).catch(() => {});
    imagesRef.current = {
      insert: insertImages,
      replace: (node, file, changes) => whileUploading(async isActive => {
        if (!IMAGE_TYPES.includes(file.type)) throw new Error('Chỉ chấp nhận ảnh JPG, PNG, GIF hoặc WebP.');
        if (file.size > 5 * 1024 * 1024) throw new Error('Mỗi ảnh cần nhỏ hơn hoặc bằng 5 MB.');
        const url = await uploadOne(file);
        if (!isActive()) return;
        // The picture may have been removed while the new one was being sent.
        if (!quill.root.contains(node)) throw new Error('Hình cần thay không còn trong bài.');
        const index = quill.getIndex(Quill.find(node));
        const kept = { width: node.getAttribute('width'), alt: node.getAttribute('alt'), geometry: node.getAttribute('data-geometry'), ...changes };
        replaceImage(quill, index, url, Object.fromEntries(Object.entries(kept).filter(([, v]) => v)));
        quill.setSelection(index, 1, 'silent');
        selectImage(quill.getLeaf(index + 1)[0].domNode);
      }),
    };

    quill = new Quill(containerRef.current, {
      theme: 'snow',
      placeholder,
      modules: {
        history: { userOnly: true },
        uploader: { mimetypes: IMAGE_TYPES, handler: uploadImages },
        ...(allowTables && {
          table: true,
          clipboard: { matchers: [['td, th', preserveTableCell]] },
        }),
        toolbar: {
          container: [
            [{ header: [1, 2, 3, 4, false] }],
            ['bold', 'italic', 'underline', 'strike'],
            [{ align: '' }, { align: 'center' }, { align: 'right' }, { align: 'justify' }],
            ['blockquote', 'code-block'],
            [{ list: 'ordered' }, { list: 'bullet' }, { list: 'check' }],
            [{ script: 'sub' }, { script: 'super' }],
            [{ color: [] }, { background: [] }],
            ['link', 'image', 'geometry', 'video'],
            ['formula'],
            ...(allowTables ? [['table']] : []),
            ['clean'],
          ],
          handlers: {
            table: () => {
              const table = quill.getModule('table');
              const range = quill.getSelection(true);
              if (!range || table.getTable(range)[0]) return;
              const size = window.prompt('Nhập số hàng × số cột (mỗi chiều tối đa 20).', '3 × 3');
              const match = size?.match(/^\s*([1-9]|1\d|20)\s*[x×]\s*([1-9]|1\d|20)\s*$/i);
              if (!match) return;
              const [line, offset] = quill.getLine(range.index);
              if (line.length() > 1) {
                const end = range.index - offset + line.length() - 1;
                quill.insertText(end, '\n', 'user');
                quill.setSelection(end + 1, 0, 'silent');
              }
              table.insertTable(Number(match[1]), Number(match[2]));
            },
            geometry: () => {
              const range = quill.getSelection(true) || { index: quill.getLength() - 1, length: 0 };
              // Selected text is taken as the statement; the figure goes below it instead of replacing it.
              const draft = quill.getContents(range.index, range.length).ops.map(({ insert }) => typeof insert === 'string' ? insert : insert.formula ? `$${insert.formula}$` : '').join('').trim();
              setGeometry({ range: { index: range.index + range.length, length: 0 }, draft });
            },
            image: () => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = IMAGE_TYPES.join(',');
              input.multiple = true;
              const range = quill.getSelection(true) || { index: quill.getLength() - 1, length: 0 };
              input.onchange = () => {
                const files = Array.from(input.files || []);
                if (files.length) uploadImages(range, files);
              };
              input.click();
            },
          },
        },
      },
    });
    quillRef.current = quill;
    const drawButton = quill.getModule('toolbar').container.querySelector('.ql-geometry');
    drawButton.textContent = 'Hình học';
    drawButton.title = 'Vẽ hình từ đề bài rồi chèn vào';
    drawButton.setAttribute('aria-label', 'Chèn hình học');
    if (allowTables) {
      const button = quill.getModule('toolbar').container.querySelector('.ql-table');
      button.textContent = 'Bảng';
      button.title = 'Chèn bảng';
      button.setAttribute('aria-label', 'Chèn bảng');
    }

    // Set initial content
    if (value) {
      quillRef.current.root.innerHTML = value;
      quill.update('silent');
      quill.history.clear();
    }

    // Handle text changes - dùng onChangeRef để tránh stale closure
    const handleChange = () => {
      if (selectedImageRef.current) {
        selectImage(quill.root.contains(selectedImageRef.current) ? selectedImageRef.current : null);
      }
      const html = quillRef.current.root.innerHTML;
      onChangeRef.current(html);
    };

    quillRef.current.on('text-change', handleChange);

    const handleImageClick = event => {
      const node = event.target instanceof HTMLImageElement ? event.target : null;
      if (node) quill.setSelection(quill.getIndex(Quill.find(node)), 1, 'silent');
      selectImage(node);
    };
    const handleSelection = range => {
      if (!range) return;
      // Only when the picture itself is selected, not when the caret merely stands beside it.
      const leaf = range.length === 1 ? quill.getLeaf(range.index + 1)[0] : null;
      selectImage(leaf?.domNode instanceof HTMLImageElement ? leaf.domNode : null);
    };
    quill.root.addEventListener('click', handleImageClick);
    quill.on('selection-change', handleSelection);
    const unstickToolbar = stickToolbar(quill);

    return () => {
      unstickToolbar();
      quill.off('text-change', handleChange);
      quill.off('selection-change', handleSelection);
      quill.root.removeEventListener('click', handleImageClick);
      selectedImageRef.current = null;
      imagesRef.current = null;
      quill.getModule('toolbar').container.remove();
      quillRef.current = null;
      containerRef.current?.replaceChildren();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync khi giá trị bên ngoài thay đổi (ví dụ: load dữ liệu bài học khi edit)
  useEffect(() => {
    if (
      quillRef.current &&
      value !== undefined &&
      value !== quillRef.current.root.innerHTML
    ) {
      documentVersionRef.current += 1;
      selectImage(null);
      quillRef.current.root.innerHTML = value || '';
      quillRef.current.update('silent');
      quillRef.current.history.clear();
    }
  }, [value]);

  return (
    <div ref={wrapperRef} className="rich-text-editor" onKeyDown={event => { if (event.key === 'Escape' && image) selectImage(null); }}>
      <div className="editor-image-help">
        <span>Ảnh: bấm nút hình ảnh, dán bằng Ctrl+V hoặc kéo thả. Bấm <strong>Hình học</strong> để vẽ hình từ đề bài. Bấm vào hình để hiện thanh chỉnh ngay tại hình, kéo góc để đổi kích thước. Dùng Ctrl+X / Ctrl+V để chuyển ảnh đến vị trí con trỏ.</span>
        {uploading > 0 && <span role="status">Đang tải ảnh… Vui lòng chờ ảnh hiện trước khi lưu bài.</span>}
        {uploadError && <span role="alert" className="text-red-600">{uploadError}</span>}
      </div>
      <div ref={containerRef} className="bg-white rounded-lg border border-gray-300" />
      {image && selectedImageRef.current && <ImageToolbox node={selectedImageRef.current} image={image} wrapper={wrapperRef}
        onResize={resizeImage} onLine={addTextLine} onReplace={pickReplacement} onClose={() => selectImage(null)}
        onAlign={align => withImage((quill, index) => quill.formatLine(index, 1, 'align', align || false, 'user'))}
        onAlt={alt => withImage((quill, index) => quill.formatText(index, 1, 'alt', alt, 'user'))}
        onDelete={() => withImage((quill, index) => quill.deleteText(index, 1, 'user'))}
        onEditGeometry={() => setGeometry({ node: selectedImageRef.current, initial: readGeometry(image.geometry) })} />}
      {geometry && <Suspense fallback={null}><GeometryDialog initial={geometry.initial} draft={geometry.draft} onInsert={saveGeometry} onClose={() => setGeometry(null)} /></Suspense>}
      <p className="text-xs text-gray-400 mt-2">
        <strong>Công thức toán:</strong> Dùng <code className="bg-gray-100 px-1 rounded">{'$x^2 + y^2$'}</code> cho công thức nội tuyến,{' '}
        <code className="bg-gray-100 px-1 rounded">{'$$\\sum_{i=1}^n x_i$$'}</code> cho công thức khối.
        Hoặc nhấn nút <strong>ƒx</strong> trên thanh công cụ.
      </p>
      <style>{`
        .rich-text-editor .editor-image-help {
          display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; font-size: 13px; color: #64748b;
        }
        .rich-text-editor .ql-editor img { cursor: pointer; }
        .rich-text-editor .ql-toolbar :is(button.ql-table, button.ql-geometry) { width: auto; }
        .ql-toolbar {
          border: 1px solid #d1d5db;
          border-bottom: none;
          border-radius: 0.5rem 0.5rem 0 0;
          background: #f9fafb;
          padding: 8px;
        }
        .ql-container {
          border: 1px solid #d1d5db;
          border-top: none;
          border-radius: 0 0 0.5rem 0.5rem;
          font-size: 16px;
          font-family: inherit;
        }
        .ql-toolbar.ql-snow .ql-picker-label {
          color: #666;
        }
        .ql-toolbar.ql-snow button,
        .ql-toolbar.ql-snow button.ql-active,
        .ql-toolbar.ql-snow .ql-picker-label {
          color: #495057;
        }
        .ql-toolbar.ql-snow button:hover,
        .ql-toolbar.ql-snow button.ql-active {
          color: #2563eb;
        }
        .ql-toolbar.ql-snow .ql-stroke {
          stroke: #495057;
        }
        .ql-toolbar.ql-snow button.ql-active .ql-stroke {
          stroke: #2563eb;
        }
        .ql-snow .ql-picker-options {
          background: white;
          border: 1px solid #e5e7eb;
          border-radius: 0.375rem;
        }
        .ql-editor {
          min-height: 300px;
          padding: 12px;
          font-size: 16px;
        }
        .ql-editor.ql-blank::before {
          color: #9ca3af;
          font-style: normal;
        }
        .ql-editor p {
          margin-bottom: 0.5rem;
          line-height: 1.6;
        }
        .ql-editor h1,
        .ql-editor h2,
        .ql-editor h3,
        .ql-editor h4 {
          margin: 1rem 0 0.5rem 0;
          font-weight: 600;
          line-height: 1.4;
        }
        .ql-editor h1 { font-size: 2rem; }
        .ql-editor h2 { font-size: 1.5rem; }
        .ql-editor h3 { font-size: 1.25rem; }
        .ql-editor h4 { font-size: 1.1rem; }
        .ql-editor ol,
        .ql-editor ul {
          margin-bottom: 0.5rem;
          margin-left: 1.5rem;
        }
        .ql-editor li {
          margin-bottom: 0.25rem;
        }
        .ql-editor blockquote {
          border-left: 4px solid #2563eb;
          padding-left: 1rem;
          margin: 0.5rem 0;
          color: #666;
        }
        .ql-editor pre {
          background: #f3f4f6;
          padding: 0.75rem;
          border-radius: 0.375rem;
          margin: 0.5rem 0;
          color: #111;
        }
        .ql-editor code {
          background: #f3f4f6;
          padding: 0.2rem 0.4rem;
          border-radius: 0.25rem;
          font-family: 'Courier New', monospace;
          font-size: 0.9em;
        }
        .ql-editor img,
        .ql-editor video {
          max-width: 100%;
          height: auto;
          margin: 0.5rem 0;
          border-radius: 0.375rem;
        }
        .ql-editor a {
          color: #2563eb;
          text-decoration: underline;
        }
        .ql-editor a:hover {
          color: #1d4ed8;
        }
        .ql-editor sup,
        .ql-editor sub {
          font-size: 0.85em;
        }
      `}</style>
    </div>
  );
}
