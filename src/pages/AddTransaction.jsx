import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { collection, addDoc, query, where, getDocs, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase/config';
import { useNavigate } from 'react-router-dom';
import { Plus, Edit2, Trash2, X, Check, ImagePlus, XCircle, Loader2 } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { logUserActivity, formatCurrencyId } from '../utils/activityLogger';

export default function AddTransaction({ user }) {
  const [type, setType] = useState('income');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [note, setNote] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  const [categories, setCategories] = useState({ expense: [], income: [] });
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editCatName, setEditCatName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [categoryUpdatingId, setCategoryUpdatingId] = useState(null);

  const navigate = useNavigate();

  const fetchCategories = async () => {
    if (!user) return;
    try {
      const q = query(collection(db, 'categories'), where('userId', '==', user.uid));
      const snapshot = await getDocs(q);

      const seen = new Set();
      const duplicatesToDelete = [];
      const uniqueDocs = [];

      snapshot.docs.forEach(docSnap => {
        const data = docSnap.data();
        if (data.type !== 'expense' && data.type !== 'income') return;
        const key = `${data.type}-${data.name.toLowerCase()}`;
        if (seen.has(key)) {
          duplicatesToDelete.push(docSnap.ref);
        } else {
          seen.add(key);
          uniqueDocs.push({ id: docSnap.id, ...data });
        }
      });

      if (duplicatesToDelete.length > 0) {
        await Promise.all(duplicatesToDelete.map(ref => deleteDoc(ref)));
      }

      const fetchedCategories = { expense: [], income: [] };
      uniqueDocs.forEach(item => {
        fetchedCategories[item.type].push(item);
      });
      setCategories(fetchedCategories);
    } catch (err) {
      console.error('fetchCategories error:', err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, [user]);

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Ukuran file terlalu besar (Maksimal 5MB)');
        return;
      }
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      let imageUrl = null;

      if (imageFile) {
        const options = {
          maxSizeMB: 1,
          maxWidthOrHeight: 1024,
          useWebWorker: true
        };
        const compressedFile = await imageCompression(imageFile, options);

        const storageRef = ref(storage, `transactions/${user.uid}/${Date.now()}_${compressedFile.name}`);
        await uploadBytes(storageRef, compressedFile);
        imageUrl = await getDownloadURL(storageRef);
      }

      // Combine selected date with current local time
      const now = new Date();
      const [year, month, day] = date.split('-');
      const finalDate = new Date(year, month - 1, day, now.getHours(), now.getMinutes(), now.getSeconds());

      const selectedCat = categories[type]?.find(c => c.id === categoryId) || categories[type]?.[0];

      const txRef = await addDoc(collection(db, 'transactions'), {
        userId: user.uid,
        type,
        amount: Number(amount),
        category: selectedCat?.name || '', // Keep for backward compatibility
        categoryId: selectedCat?.id || '',
        date: finalDate.toISOString(),
        note,
        imageUrl,
        createdAt: new Date().toISOString()
      });

      const typeLabel = type === 'income' ? 'pemasukan' : 'pengeluaran';
      const catLabel = selectedCat?.name ? ` (${selectedCat.name})` : '';
      await logUserActivity(
        user,
        'transaction_create',
        `Menambah ${typeLabel} ${formatCurrencyId(amount)}${catLabel}`,
        {
          transactionId: txRef.id,
          type,
          amount: Number(amount),
          category: selectedCat?.name || '',
          note: note || '',
        }
      );

      navigate('/');
    } catch (error) {
      console.error(error);
      alert('Gagal menambahkan transaksi');
    }
    setLoading(false);
  };

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      const catName = newCatName.trim();
      await addDoc(collection(db, 'categories'), {
        userId: user.uid,
        type,
        name: catName,
        createdAt: new Date().toISOString()
      });
      await logUserActivity(
        user,
        'category_create',
        `Menambah kategori ${type === 'income' ? 'pemasukan' : 'pengeluaran'} "${catName}"`,
        { type, name: catName }
      );
      setNewCatName('');
      await fetchCategories();
    } catch (err) {
      console.error('handleAddCategory error:', err);
      alert('Gagal menambah kategori: ' + err.message);
    }
  };

  const handleUpdateCategory = async (catId) => {
    if (!editCatName.trim()) return;
    setCategoryUpdatingId(catId);
    try {
      // Find the old category name from current state
      let oldName = '';
      for (const t of ['income', 'expense']) {
        const found = categories[t].find(c => c.id === catId);
        if (found) {
          oldName = found.name;
          break;
        }
      }

      const newName = editCatName.trim();

      // Update the category document
      await updateDoc(doc(db, 'categories', catId), { name: newName });

      // Keep the batch update logic to fix old data that doesn't have categoryId yet
      if (oldName && oldName !== newName) {
        const txQuery = query(
          collection(db, 'transactions'),
          where('userId', '==', user.uid)
        );
        const txSnapshot = await getDocs(txQuery);
        const matchingDocs = txSnapshot.docs.filter(d => d.data().category === oldName && !d.data().categoryId);
        if (matchingDocs.length > 0) {
          const updatePromises = matchingDocs.map(txDoc =>
            updateDoc(doc(db, 'transactions', txDoc.id), { category: newName, categoryId: catId })
          );
          await Promise.all(updatePromises);
        }
      }

      await logUserActivity(
        user,
        'category_update',
        `Mengubah kategori "${oldName || '-'}" menjadi "${newName}"`,
        { categoryId: catId, oldName, newName }
      );

      setEditingCatId(null);
      setEditCatName('');
      await fetchCategories();
    } catch (err) {
      console.error(err);
      alert('Gagal mengubah kategori: ' + err.message);
    } finally {
      setCategoryUpdatingId(null);
    }
  };

  const handleDeleteCategory = async (id) => {
    try {
      let deletedName = '';
      for (const t of ['income', 'expense']) {
        const found = categories[t].find(c => c.id === id);
        if (found) {
          deletedName = found.name;
          break;
        }
      }
      await deleteDoc(doc(db, 'categories', id));
      await logUserActivity(
        user,
        'category_delete',
        `Menghapus kategori "${deletedName || '-'}"`,
        { categoryId: id, name: deletedName }
      );
      setConfirmDeleteId(null);
      await fetchCategories();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <>
      <div className="page-container animate-fade-in">
        <div className="header-title">
          <span>Tambah Transaksi</span>
        </div>

        <div className="glass-card">
          {/* Tab Pemasukan / Pengeluaran */}
          <div className="flex gap-2 p-1" style={{ background: '#f3f4f6', borderRadius: '14px', marginBottom: '24px' }}>
            <button
              type="button"
              className="btn btn-block"
              style={{
                background: type === 'income' ? '#fff' : 'transparent',
                color: type === 'income' ? 'var(--success)' : 'var(--text-muted)',
                boxShadow: type === 'income' ? '0 2px 8px rgba(0,0,0,0.05)' : 'none',
                padding: '10px'
              }}
              onClick={() => { setType('income'); setCategoryId(''); }}
            >
              Pemasukan
            </button>
            <button
              type="button"
              className="btn btn-block"
              style={{
                background: type === 'expense' ? '#fff' : 'transparent',
                color: type === 'expense' ? 'var(--danger)' : 'var(--text-muted)',
                boxShadow: type === 'expense' ? '0 2px 8px rgba(0,0,0,0.05)' : 'none',
                padding: '10px'
              }}
              onClick={() => { setType('expense'); setCategoryId(''); }}
            >
              Pengeluaran
            </button>
          </div>

          {/* Form Transaksi */}
          <form onSubmit={handleSubmit} className="animate-slide-up">
            <div className="input-group">
              <label>Nominal (Rp)</label>
              <input
                type="number"
                className="input-field"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                min="1"
                style={{ fontSize: '24px', fontWeight: 600, padding: '16px' }}
              />
            </div>

            <div className="input-group">
              <div className="flex justify-between items-center mb-2">
                <label style={{ marginBottom: 0 }}>Kategori</label>
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(true)}
                  style={{ fontSize: '13px', color: 'var(--primary)', background: 'none', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                >
                  Kelola Kategori
                </button>
              </div>
              <select
                className="input-field"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                <option value="" disabled>Pilih Kategori</option>
                {categories[type]?.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>Tanggal</label>
              <input
                type="date"
                className="input-field"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className="input-group">
              <label>Catatan (Opsional)</label>
              <input
                type="text"
                className="input-field"
                placeholder="Tulis catatan..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label>Upload Gambar (Opsional)</label>
              {!imagePreview ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed #e5e7eb', borderRadius: '14px', padding: '24px',
                    textAlign: 'center', cursor: 'pointer', background: '#f9fafb',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px'
                  }}
                >
                  <ImagePlus size={28} color="var(--primary)" opacity={0.7} />
                  <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 500 }}>
                    Ketuk untuk unggah gambar.
                  </span>
                </div>
              ) : (
                <div style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                  <img src={imagePreview} alt="Preview" style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '200px', objectFit: 'cover' }} />
                  <button
                    type="button"
                    onClick={removeImage}
                    style={{
                      position: 'absolute', top: '8px', right: '8px',
                      background: 'rgba(255,255,255,0.9)', border: 'none', borderRadius: '50%',
                      padding: '4px', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}
                  >
                    <XCircle size={20} color="var(--danger)" />
                  </button>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                onChange={handleImageChange}
                style={{ display: 'none' }}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block mt-4" disabled={loading || !amount}>
              {loading ? 'Menyimpan...' : 'Simpan Transaksi'}
            </button>
          </form>
        </div>
      </div>

      {showCategoryModal && createPortal(
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)', zIndex: 9999,
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center'
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowCategoryModal(false); }}
        >
          {confirmDeleteId && (
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              zIndex: 10000, background: 'rgba(0,0,0,0.15)'
            }}>
              <div style={{
                background: '#fff', borderRadius: '20px', padding: '28px 24px',
                width: '85%', maxWidth: '340px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
                textAlign: 'center'
              }}>
                <h4 style={{ fontWeight: 700, fontSize: '17px', marginBottom: '8px' }}>Hapus Kategori?</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
                  Kategori ini akan dihapus permanen.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1.5px solid #e5e7eb', background: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '15px' }}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(confirmDeleteId)}
                    style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: 'var(--danger)', color: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '15px' }}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            </div>
          )}

          <div
            style={{
              background: '#fff', width: '100%', maxWidth: '500px',
              borderTopLeftRadius: '24px', borderTopRightRadius: '24px',
              padding: '24px', maxHeight: '80vh', overflowY: 'auto'
            }}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>
                Kelola Kategori {type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
              </h3>
              <button
                onClick={() => setShowCategoryModal(false)}
                style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', padding: '6px', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex gap-2 mb-6">
              <input
                type="text"
                className="input-field"
                placeholder="Kategori baru..."
                value={newCatName}
                onChange={e => setNewCatName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCategory(); } }}
                style={{ flex: 1, marginBottom: 0 }}
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="btn btn-primary"
                style={{ padding: '0 16px' }}
              >
                <Plus size={20} />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {categories[type]?.map(c => (
                <div
                  key={c.id}
                  className="flex justify-between items-center p-3"
                  style={{ background: '#f9fafb', borderRadius: '12px', border: '1px solid #f3f4f6' }}
                >
                  {editingCatId === c.id ? (
                    <div className="flex gap-2 w-full">
                      <input
                        type="text"
                        className="input-field"
                        value={editCatName}
                        onChange={e => setEditCatName(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleUpdateCategory(c.id); } }}
                        style={{ flex: 1, marginBottom: 0, padding: '8px' }}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateCategory(c.id)}
                        disabled={categoryUpdatingId === c.id}
                        style={{ background: '#d1fae5', color: 'var(--success)', border: 'none', borderRadius: '8px', padding: '8px', cursor: categoryUpdatingId === c.id ? 'not-allowed' : 'pointer', opacity: categoryUpdatingId === c.id ? 0.7 : 1 }}
                      >
                        {categoryUpdatingId === c.id ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        style={{ background: '#fee2e2', color: 'var(--danger)', border: 'none', borderRadius: '8px', padding: '8px', cursor: 'pointer' }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span style={{ fontWeight: 500 }}>{c.name}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setEditingCatId(c.id); setEditCatName(c.name); }}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', padding: '4px', cursor: 'pointer' }}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(c.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--danger)', padding: '4px', cursor: 'pointer' }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {categories[type]?.length === 0 && (
                <div className="text-center text-muted" style={{ padding: '24px' }}>Belum ada kategori</div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
