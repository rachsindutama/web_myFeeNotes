import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot, doc, deleteDoc, updateDoc, getDocs, addDoc, getDoc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase/config';
import { format, startOfMonth, endOfMonth, startOfYear, endOfYear, startOfDay, endOfDay } from 'date-fns';
import { id } from 'date-fns/locale';
import { ArrowDownCircle, ArrowUpCircle, X, Trash2, Calendar, Tag, FileText, ImageIcon, Edit, ImagePlus, XCircle, TrendingUp, Check, Plus, PieChart, Loader2, Download, ShieldCheck, ChevronDown } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import html2canvas from 'html2canvas';
import { isAdminUser } from '../utils/admin';
import { logUserActivity, formatCurrencyId } from '../utils/activityLogger';

export default function Dashboard({ user }) {
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState([]);
  const [filterType, setFilterType] = useState('month'); // 'day', 'semi_month', 'month', 'year', 'range'
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [semiPeriod, setSemiPeriod] = useState(() => (new Date().getDate() <= 15 ? 1 : 2)); // 1: 1-15, 2: 16-end
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [showSemiMonthNewBadge, setShowSemiMonthNewBadge] = useState(() => {
    if (!user?.uid) return true;
    try {
      return localStorage.getItem(`myfeenotes_seen_semi_month_${user.uid}`) !== 'true';
    } catch {
      return true;
    }
  });
  const filterDropdownRef = useRef(null);
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showTrend, setShowTrend] = useState(false);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [txFilter, setTxFilter] = useState('all'); // 'all', 'income', 'expense'
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryStatFilter, setCategoryStatFilter] = useState('income');
  const [chartTab, setChartTab] = useState('trend'); // 'trend' | 'category'

  // Edit Mode States
  const [isEditing, setIsEditing] = useState(false);
  const [editAmount, setEditAmount] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editImageFile, setEditImageFile] = useState(null);
  const [editImagePreview, setEditImagePreview] = useState(null);
  const [categories, setCategories] = useState({ expense: [], income: [] });
  const [editLoading, setEditLoading] = useState(false);

  // Category Management States
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editCatName, setEditCatName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [categoryUpdatingId, setCategoryUpdatingId] = useState(null);

  const fileInputRef = useRef(null);
  const reportTableRef = useRef(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const fetchCategories = async () => {
    if (!user) return;
    try {
      const q = query(collection(db, 'categories'), where('userId', '==', user.uid));
      const snapshot = await getDocs(q);

      const seen = new Set();
      const uniqueDocs = [];
      snapshot.docs.forEach(docSnap => {
        const data = docSnap.data();
        if (data.type !== 'expense' && data.type !== 'income') return;
        const key = `${data.type}-${data.name.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          uniqueDocs.push({ id: docSnap.id, ...data });
        }
      });

      const fetchedCategories = { expense: [], income: [] };
      uniqueDocs.forEach(item => {
        fetchedCategories[item.type].push(item);
      });
      setCategories(fetchedCategories);
    } catch (err) {
      console.error('fetchCategories error:', err);
    }
  };

  const handleAddCategory = async () => {
    if (!newCatName.trim() || !selectedTransaction) return;
    try {
      const catName = newCatName.trim();
      await addDoc(collection(db, 'categories'), {
        userId: user.uid,
        type: selectedTransaction.type,
        name: catName,
        createdAt: new Date().toISOString()
      });
      await logUserActivity(
        user,
        'category_create',
        `Menambah kategori ${selectedTransaction.type === 'income' ? 'pemasukan' : 'pengeluaran'} "${catName}"`,
        { type: selectedTransaction.type, name: catName }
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
      for (const type of ['income', 'expense']) {
        const found = categories[type].find(c => c.id === catId);
        if (found) {
          oldName = found.name;
          break;
        }
      }

      const newName = editCatName.trim();

      // Update the category document
      await updateDoc(doc(db, 'categories', catId), { name: newName });

      // Update all transactions that use the old category name
      // Use already-loaded transactions state (no composite index needed)
      if (oldName && oldName !== newName) {
        const matchingTxs = transactions.filter(t => t.category === oldName);
        if (matchingTxs.length > 0) {
          const updatePromises = matchingTxs.map(t =>
            updateDoc(doc(db, 'transactions', t.id), { category: newName })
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
      for (const type of ['income', 'expense']) {
        const found = categories[type].find(c => c.id === id);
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

  useEffect(() => {
    fetchCategories();
  }, [user]);

  // Sync one-time 'NEW' badge status for semi-monthly filter from Firestore
  useEffect(() => {
    if (!user?.uid) return undefined;
    let isMounted = true;
    const storageKey = `myfeenotes_seen_semi_month_${user.uid}`;

    try {
      if (localStorage.getItem(storageKey) === 'true') {
        return undefined;
      }
    } catch {
      // Ignore storage read errors
    }

    getDoc(doc(db, 'users', user.uid))
      .then((snap) => {
        if (!isMounted) return;
        const alreadySeen = Boolean(snap.exists() && snap.data()?.seenFeatures?.semiMonthFilter);
        if (alreadySeen) {
          setShowSemiMonthNewBadge(false);
          try {
            localStorage.setItem(storageKey, 'true');
          } catch {
            // Ignore storage write errors
          }
        } else {
          setShowSemiMonthNewBadge(true);
        }
      })
      .catch((err) => {
        console.error('Failed to check semiMonthFilter badge status:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [user?.uid]);

  // Close period filter dropdown on outside click or Escape
  useEffect(() => {
    if (!showFilterDropdown) return undefined;
    const handleClickOutside = (event) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(event.target)) {
        setShowFilterDropdown(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowFilterDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showFilterDropdown]);

  const handleSelectFilterType = (nextType) => {
    setFilterType(nextType);
    setShowFilterDropdown(false);

    if (nextType === 'semi_month') {
      setSemiPeriod(selectedDate.getDate() <= 15 ? 1 : 2);
      if (showSemiMonthNewBadge) {
        setShowSemiMonthNewBadge(false);
        if (user?.uid) {
          try {
            localStorage.setItem(`myfeenotes_seen_semi_month_${user.uid}`, 'true');
          } catch {
            // Ignore storage write errors
          }
          setDoc(
            doc(db, 'users', user.uid),
            { seenFeatures: { semiMonthFilter: true } },
            { merge: true }
          ).catch((err) => {
            console.error('Failed to persist semiMonthFilter badge dismissal:', err);
          });
        }
      }
    }
  };

  const getSemiMonthRange = (dateObj, period) => {
    const year = dateObj.getFullYear();
    const month = dateObj.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startDay = period === 1 ? 1 : 16;
    const endDay = period === 1 ? 15 : daysInMonth;
    return {
      year,
      month,
      daysInMonth,
      startDay,
      endDay,
      startDate: new Date(year, month, startDay, 0, 0, 0, 0),
      endDate: new Date(year, month, endDay, 23, 59, 59, 999),
    };
  };

  // Store original date info to preserve timestamp when user doesn't change the date
  const [originalDate, setOriginalDate] = useState('');
  const [originalDateOnly, setOriginalDateOnly] = useState('');

  const startEditing = (t) => {
    setEditAmount(t.amount.toString());

    // Find the category ID from the stored name if categoryId doesn't exist (backward compatibility)
    let initialCatId = t.categoryId || '';
    if (!initialCatId && t.category) {
      const found = categories[t.type]?.find(c => c.name === t.category);
      if (found) initialCatId = found.id;
    }
    setEditCategoryId(initialCatId);
    // Use local date object to get the correct local date (not UTC from ISO split)
    const localDate = new Date(t.date);
    const dateOnly = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
    setEditDate(dateOnly);
    setOriginalDate(t.date); // Full ISO string with time
    setOriginalDateOnly(dateOnly); // Local date part for comparison
    setEditNote(t.note || '');
    setEditImageFile(null);
    setEditImagePreview(t.imageUrl || null);
    setIsEditing(false); // Reset to ensure modal transitions cleanly
    setTimeout(() => setIsEditing(true), 50);
  };

  const handleEditImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Ukuran file terlalu besar (Maksimal 5MB)');
        return;
      }
      setEditImageFile(file);
      setEditImagePreview(URL.createObjectURL(file));
    }
  };

  const removeEditImage = () => {
    setEditImageFile(null);
    setEditImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDeleteTransaction = async (id) => {
    try {
      const deletedTx = selectedTransaction || transactions.find(t => t.id === id);
      await deleteDoc(doc(db, 'transactions', id));
      if (deletedTx) {
        const typeLabel = deletedTx.type === 'income' ? 'pemasukan' : 'pengeluaran';
        const catName = getCategoryName(deletedTx);
        await logUserActivity(
          user,
          'transaction_delete',
          `Menghapus ${typeLabel} ${formatCurrencyId(deletedTx.amount)}${catName ? ` (${catName})` : ''}`,
          {
            transactionId: id,
            type: deletedTx.type,
            amount: Number(deletedTx.amount) || 0,
            category: catName,
          }
        );
      }
      setSelectedTransaction(null);
      setShowConfirmDelete(false);
    } catch (err) {
      console.error('Gagal menghapus transaksi:', err);
      alert('Gagal menghapus transaksi');
    }
  };

  const handleUpdateTransaction = async (e) => {
    e.preventDefault();
    if (!editAmount || Number(editAmount) <= 0) {
      alert('Nominal harus lebih dari 0');
      return;
    }
    setEditLoading(true);
    try {
      let imageUrl = selectedTransaction.imageUrl || null;

      if (!editImagePreview) {
        imageUrl = null;
      }

      if (editImageFile) {
        const options = {
          maxSizeMB: 1,
          maxWidthOrHeight: 1024,
          useWebWorker: true
        };
        const compressedFile = await imageCompression(editImageFile, options);

        const storageRef = ref(storage, `transactions/${user.uid}/${Date.now()}_${compressedFile.name}`);
        await uploadBytes(storageRef, compressedFile);
        imageUrl = await getDownloadURL(storageRef);
      }

      // Only change the date if the user actually modified it
      let finalDate;
      if (editDate === originalDateOnly) {
        // User didn't change the date, keep original timestamp exactly
        finalDate = originalDate;
      } else {
        // User changed the date — construct with LOCAL timezone, preserving original time
        const [year, month, day] = editDate.split('-');
        const origDate = new Date(originalDate);
        const localDate = new Date(
          Number(year), Number(month) - 1, Number(day),
          origDate.getHours(), origDate.getMinutes(), origDate.getSeconds()
        );
        finalDate = localDate.toISOString();
      }

      const selectedCat = categories[selectedTransaction.type]?.find(c => c.id === editCategoryId) || categories[selectedTransaction.type]?.[0];

      const updatedData = {
        amount: Number(editAmount),
        category: selectedCat?.name || '', // Keep for backward compatibility
        categoryId: selectedCat?.id || '',
        date: finalDate,
        note: editNote,
        imageUrl
      };

      await updateDoc(doc(db, 'transactions', selectedTransaction.id), updatedData);

      const typeLabel = selectedTransaction.type === 'income' ? 'pemasukan' : 'pengeluaran';
      const catLabel = selectedCat?.name ? ` (${selectedCat.name})` : '';
      await logUserActivity(
        user,
        'transaction_update',
        `Mengubah ${typeLabel} menjadi ${formatCurrencyId(updatedData.amount)}${catLabel}`,
        {
          transactionId: selectedTransaction.id,
          type: selectedTransaction.type,
          amount: updatedData.amount,
          category: selectedCat?.name || '',
          note: editNote || '',
        }
      );

      setSelectedTransaction({
        ...selectedTransaction,
        ...updatedData
      });
      setIsEditing(false);
    } catch (err) {
      console.error('Gagal memperbarui transaksi:', err);
      alert('Gagal memperbarui transaksi: ' + err.message);
    }
    setEditLoading(false);
  };

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'transactions'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Sort in client to avoid requiring a composite index initially
      data.sort((a, b) => new Date(b.date) - new Date(a.date));
      setTransactions(data);
    });

    return () => unsubscribe();
  }, [user]);

  // Self-healing migration: assign categoryId to old/orphaned transactions
  useEffect(() => {
    if (transactions.length > 0 && (categories.income.length > 0 || categories.expense.length > 0)) {
      const migrations = [];
      transactions.forEach(t => {
        // Check if categoryId is missing OR points to a deleted category
        const isOrphaned = !t.categoryId || !categories[t.type]?.some(c => c.id === t.categoryId);

        if (isOrphaned && t.category) {
          // Try to find a matching category by name
          const matchedCat = categories[t.type]?.find(c => c.name === t.category);
          if (matchedCat) {
            migrations.push(updateDoc(doc(db, 'transactions', t.id), { categoryId: matchedCat.id }));
          }
        }
      });
      if (migrations.length > 0) {
        Promise.all(migrations).catch(e => console.error('Migration error:', e));
      }
    }
  }, [transactions, categories]);

  const getCategoryName = (t) => {
    if (t.categoryId) {
      const cat = categories[t.type]?.find(c => c.id === t.categoryId);
      if (cat) return cat.name;
    }
    return t.category || ''; // Fallback for backward compatibility
  };

  const filteredTransactions = transactions.filter(t => {
    const tDate = new Date(t.date);
    if (filterType === 'semi_month') {
      const { startDate, endDate } = getSemiMonthRange(selectedDate, semiPeriod);
      return tDate >= startDate && tDate <= endDate;
    }
    if (filterType === 'month') {
      return tDate >= startOfMonth(selectedDate) && tDate <= endOfMonth(selectedDate);
    }
    if (filterType === 'year') {
      return tDate >= startOfYear(selectedDate) && tDate <= endOfYear(selectedDate);
    }
    if (filterType === 'range' && dateRange.start && dateRange.end) {
      return tDate >= new Date(dateRange.start + 'T00:00:00') && tDate <= new Date(dateRange.end + 'T23:59:59');
    }
    if (filterType === 'day') {
      return tDate >= startOfDay(selectedDate) && tDate <= endOfDay(selectedDate);
    }
    return true;
  });

  const totalIncome = filteredTransactions
    .filter(t => t.type === 'income')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const totalExpense = filteredTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const balance = totalIncome - totalExpense;

  const getInitialBalance = () => {
    let startDate = null;
    if (filterType === 'semi_month') {
      startDate = getSemiMonthRange(selectedDate, semiPeriod).startDate;
    } else if (filterType === 'month') {
      startDate = startOfMonth(selectedDate);
    } else if (filterType === 'year') {
      startDate = startOfYear(selectedDate);
    } else if (filterType === 'range' && dateRange.start) {
      startDate = new Date(dateRange.start + 'T00:00:00');
    } else if (filterType === 'day') {
      startDate = startOfDay(selectedDate);
    }

    if (!startDate) return 0;

    let initial = 0;
    transactions.forEach(t => {
      if (new Date(t.date) < startDate) {
        initial += (t.type === 'income' ? t.amount : -t.amount);
      }
    });
    return initial;
  };

  const getTrendData = () => {
    if (filteredTransactions.length === 0) return [];

    const sorted = [...filteredTransactions].sort((a, b) => new Date(a.date) - new Date(b.date));

    if (filterType === 'semi_month') {
      const { year, month, startDay, endDay } = getSemiMonthRange(selectedDate, semiPeriod);
      const dailyIncome = {};
      const dailyExpense = {};
      for (let d = startDay; d <= endDay; d++) {
        dailyIncome[d] = 0;
        dailyExpense[d] = 0;
      }

      sorted.forEach(t => {
        const tDate = new Date(t.date);
        if (tDate.getFullYear() === year && tDate.getMonth() === month) {
          const day = tDate.getDate();
          if (day >= startDay && day <= endDay) {
            if (t.type === 'income') {
              dailyIncome[day] += t.amount;
            } else {
              dailyExpense[day] += t.amount;
            }
          }
        }
      });

      let runningIncome = 0;
      let runningExpense = 0;
      const data = [];
      const shortMonth = selectedDate.toLocaleDateString('id-ID', { month: 'short' });
      for (let d = startDay; d <= endDay; d++) {
        runningIncome += dailyIncome[d];
        runningExpense += dailyExpense[d];
        const dateStr = `${d} ${shortMonth}`;
        data.push({ label: d.toString(), dateStr, income: runningIncome, expense: runningExpense });
      }
      return data;
    }

    if (filterType === 'month') {
      const year = selectedDate.getFullYear();
      const month = selectedDate.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();

      const dailyIncome = {};
      const dailyExpense = {};
      for (let d = 1; d <= daysInMonth; d++) {
        dailyIncome[d] = 0;
        dailyExpense[d] = 0;
      }

      sorted.forEach(t => {
        const tDate = new Date(t.date);
        if (tDate.getFullYear() === year && tDate.getMonth() === month) {
          const day = tDate.getDate();
          if (t.type === 'income') {
            dailyIncome[day] += t.amount;
          } else {
            dailyExpense[day] += t.amount;
          }
        }
      });

      let runningIncome = 0;
      let runningExpense = 0;
      const data = [];
      for (let d = 1; d <= daysInMonth; d++) {
        runningIncome += dailyIncome[d];
        runningExpense += dailyExpense[d];
        const dateStr = `${d} ${selectedDate.toLocaleDateString('id-ID', { month: 'short' })}`;
        data.push({ label: d.toString(), dateStr, income: runningIncome, expense: runningExpense });
      }
      return data;
    }

    if (filterType === 'year') {
      const year = selectedDate.getFullYear();
      const monthlyIncome = Array(12).fill(0);
      const monthlyExpense = Array(12).fill(0);

      sorted.forEach(t => {
        const tDate = new Date(t.date);
        if (tDate.getFullYear() === year) {
          const m = tDate.getMonth();
          if (t.type === 'income') {
            monthlyIncome[m] += t.amount;
          } else {
            monthlyExpense[m] += t.amount;
          }
        }
      });

      let runningIncome = 0;
      let runningExpense = 0;
      const monthsLabel = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return monthsLabel.map((label, idx) => {
        runningIncome += monthlyIncome[idx];
        runningExpense += monthlyExpense[idx];
        const dateStr = `${label} ${year}`;
        return { label, dateStr, income: runningIncome, expense: runningExpense };
      });
    }

    if (filterType === 'range') {
      const dailyIncome = {};
      const dailyExpense = {};
      sorted.forEach(t => {
        const dateStr = t.date.split('T')[0];
        if (t.type === 'income') {
          dailyIncome[dateStr] = (dailyIncome[dateStr] || 0) + t.amount;
        } else {
          dailyExpense[dateStr] = (dailyExpense[dateStr] || 0) + t.amount;
        }
      });

      const allDatesSet = new Set([...Object.keys(dailyIncome), ...Object.keys(dailyExpense)]);
      const uniqueDates = Array.from(allDatesSet).sort();
      if (uniqueDates.length === 0) return [];

      let runningIncome = 0;
      let runningExpense = 0;
      return uniqueDates.map(dateStr => {
        runningIncome += (dailyIncome[dateStr] || 0);
        runningExpense += (dailyExpense[dateStr] || 0);
        const formattedDate = format(new Date(dateStr), 'dd MMM', { locale: id });
        return { label: format(new Date(dateStr), 'dd'), dateStr: formattedDate, income: runningIncome, expense: runningExpense };
      });
    }

    return [];
  };

  const handleMouseMove = (e, dataset, paddingLeft, paddingRight, width) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const svgWidth = rect.width;

    const scale = width / svgWidth;
    const clickXInViewBox = x * scale;

    const chartAreaWidth = width - paddingLeft - paddingRight;
    const relativeX = clickXInViewBox - paddingLeft;
    let percentage = relativeX / chartAreaWidth;
    percentage = Math.max(0, Math.min(1, percentage));

    const index = Math.round(percentage * (dataset.length - 1));
    if (index >= 0 && index < dataset.length) {
      setHoveredPoint({ ...dataset[index], index });
    }
  };

  const handleMouseLeave = () => {
    setHoveredPoint(null);
  };

  const getTooltipX = (dataset, paddingLeft, paddingRight, width) => {
    if (!hoveredPoint) return 0;
    const xVal = paddingLeft + (hoveredPoint.index / (dataset.length - 1)) * (width - paddingLeft - paddingRight);
    return (xVal / width) * 100;
  };

  const formatYLabel = (val) => {
    if (Math.abs(val) >= 1000000) {
      return `Rp ${(val / 1000000).toFixed(1).replace('.0', '')}jt`;
    }
    if (Math.abs(val) >= 1000) {
      return `Rp ${(val / 1000).toFixed(0)}rb`;
    }
    return `Rp ${val}`;
  };

  const getFilterLabel = () => {
    if (filterType === 'semi_month') {
      const { startDay, endDay } = getSemiMonthRange(selectedDate, semiPeriod);
      return `${startDay}–${endDay} ${format(selectedDate, 'MMMM yyyy', { locale: id })}`;
    }
    if (filterType === 'month') return format(selectedDate, 'MMMM yyyy', { locale: id });
    if (filterType === 'year') return format(selectedDate, 'yyyy');
    if (filterType === 'day') return format(selectedDate, 'dd MMMM yyyy', { locale: id });
    if (filterType === 'range' && dateRange.start && dateRange.end) {
      return `${format(new Date(dateRange.start), 'dd MMM yyyy', { locale: id })} \u2013 ${format(new Date(dateRange.end), 'dd MMM yyyy', { locale: id })}`;
    }
    return 'Semua Waktu';
  };

  const handleDownloadReport = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const canvas = await html2canvas(reportTableRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });
      const link = document.createElement('a');
      const txTypeLabel = txFilter === 'all' ? 'Semua' : txFilter === 'income' ? 'Pemasukan' : 'Pengeluaran';
      link.download = `Laporan_${txTypeLabel}_${getFilterLabel().replace(/[\s\u2013]+/g, '_')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error('Download error:', err);
      alert('Gagal mengunduh laporan.');
    }
    setIsDownloading(false);
  };

  return (
    <div className="page-container animate-fade-in">
      <div className="header-title">
        <span>Dashboard</span>
        {isAdminUser(user) && (
          <button
            type="button"
            onClick={() => navigate('/admin')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 12px',
              borderRadius: '12px',
              border: '1px solid #c7d2fe',
              background: '#eef2ff',
              color: 'var(--primary)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            <ShieldCheck size={15} />
            <span>Admin</span>
          </button>
        )}
      </div>

      <div
        onClick={() => setShowTrend(!showTrend)}
        className="glass-card mb-5"
        style={{
          background: 'linear-gradient(135deg, var(--primary) 0%, #3730a3 100%)',
          color: 'white',
          border: 'none',
          boxShadow: '0 10px 30px rgba(79, 70, 229, 0.3)',
          cursor: 'pointer',
          position: 'relative',
          transition: 'transform 0.2s, box-shadow 0.2s'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'translateY(-2px)';
          e.currentTarget.style.boxShadow = '0 12px 36px rgba(79, 70, 229, 0.4)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'none';
          e.currentTarget.style.boxShadow = '0 10px 30px rgba(79, 70, 229, 0.3)';
        }}
      >
        <div className="flex justify-between items-center" style={{ marginBottom: '8px' }}>
          <div style={{ fontSize: '14px', opacity: 0.8 }}>Total Saldo</div>
          <div style={{ fontSize: '11px', background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
            <span>Tren</span>
            <TrendingUp size={12} />
          </div>
        </div>
        <div style={{ fontSize: '32px', fontWeight: 700, marginBottom: '24px' }}>
          Rp {balance.toLocaleString('id-ID')}
        </div>
        <div className="flex justify-between">
          <div className="flex items-center gap-2">
            <div style={{ background: 'rgba(255,255,255,0.2)', padding: '8px', borderRadius: '12px' }}>
              <ArrowDownCircle size={20} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: '12px', opacity: 0.8 }}>Pemasukan</div>
              <div style={{ fontWeight: 600 }}>Rp {totalIncome.toLocaleString('id-ID')}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div style={{ background: 'rgba(255,255,255,0.2)', padding: '8px', borderRadius: '12px' }}>
              <ArrowUpCircle size={20} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: '12px', opacity: 0.8 }}>Pengeluaran</div>
              <div style={{ fontWeight: 600 }}>Rp {totalExpense.toLocaleString('id-ID')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Trend Chart Card */}
      {showTrend && (
        <div
          className="glass-card mb-5 animate-slide-up"
          style={{
            padding: '20px 16px',
            position: 'relative',
            overflow: 'hidden',
            background: 'var(--card-bg, #fff)',
            border: '1px solid var(--border-color, #e5e7eb)'
          }}
        >
          {/* Header Row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <div style={{ flex: 1 }}>
              <h4 style={{ fontWeight: 700, fontSize: '15px', margin: 0, color: 'var(--text-main)', lineHeight: 1.3 }}>
                Pemasukan vs Pengeluaran
              </h4>
              <p className="text-muted" style={{ fontSize: '12px', margin: '2px 0 0 0' }}>
                {filterType === 'semi_month' && getFilterLabel()}
                {filterType === 'month' && format(selectedDate, 'MMMM yyyy', { locale: id })}
                {filterType === 'year' && format(selectedDate, 'yyyy', { locale: id })}
                {filterType === 'day' && format(selectedDate, 'dd MMMM yyyy', { locale: id })}
                {filterType === 'range' && `${dateRange.start ? format(new Date(dateRange.start), 'dd MMM yyyy', { locale: id }) : ''} – ${dateRange.end ? format(new Date(dateRange.end), 'dd MMM yyyy', { locale: id }) : ''}`}
              </p>
            </div>
            <button
              onClick={() => setShowTrend(false)}
              style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: '12px' }}
            >
              <X size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', background: '#f3f4f6', borderRadius: '8px', padding: '2px', width: 'fit-content' }}>
              <button
                onClick={() => setChartTab('trend')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  border: 'none',
                  background: chartTab === 'trend' ? '#fff' : 'transparent',
                  color: chartTab === 'trend' ? 'var(--primary)' : 'var(--text-muted)',
                  boxShadow: chartTab === 'trend' ? '0 2px 4px rgba(0,0,0,0.05)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <TrendingUp size={16} />
              </button>
              <button
                onClick={() => setChartTab('category')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  border: 'none',
                  background: chartTab === 'category' ? '#fff' : 'transparent',
                  color: chartTab === 'category' ? 'var(--primary)' : 'var(--text-muted)',
                  boxShadow: chartTab === 'category' ? '0 2px 4px rgba(0,0,0,0.05)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <PieChart size={16} />
              </button>
            </div>

            {chartTab === 'category' && (
              <div style={{ display: 'flex', background: '#f3f4f6', borderRadius: '8px', padding: '2px' }}>
                <button
                  onClick={() => setCategoryStatFilter('income')}
                  style={{
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: 'none',
                    background: categoryStatFilter === 'income' ? '#fff' : 'transparent',
                    color: categoryStatFilter === 'income' ? '#10b981' : 'var(--text-muted)',
                    boxShadow: categoryStatFilter === 'income' ? '0 2px 4px rgba(0,0,0,0.05)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  Masuk
                </button>
                <button
                  onClick={() => setCategoryStatFilter('expense')}
                  style={{
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: 'none',
                    background: categoryStatFilter === 'expense' ? '#fff' : 'transparent',
                    color: categoryStatFilter === 'expense' ? '#ef4444' : 'var(--text-muted)',
                    boxShadow: categoryStatFilter === 'expense' ? '0 2px 4px rgba(0,0,0,0.05)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  Keluar
                </button>
              </div>
            )}
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="text-center text-muted" style={{ fontSize: '14px', padding: '32px 0' }}>
              Belum ada transaksi di periode ini.
            </div>
          ) : (
            (() => {
              const dataset = getTrendData();
              if (dataset.length === 0) return null;

              const minVal = 0;
              let maxVal = Math.max(...dataset.map(d => Math.max(d.income, d.expense)));

              if (maxVal === 0) {
                maxVal = 10000;
              } else {
                maxVal = maxVal * 1.15;
              }

              const width = 500;
              const height = 240;
              const paddingLeft = 55;
              const paddingRight = 15;
              const paddingTop = 15;
              const paddingBottom = 28;

              const pointsIncome = dataset.map((d, i) => {
                const x = paddingLeft + (i / (dataset.length - 1)) * (width - paddingLeft - paddingRight);
                const y = height - paddingBottom - ((d.income - minVal) / (maxVal - minVal)) * (height - paddingTop - paddingBottom);
                return `${x},${y}`;
              });
              const pathIncomeD = `M ${pointsIncome.join(' L ')}`;

              const pointsExpense = dataset.map((d, i) => {
                const x = paddingLeft + (i / (dataset.length - 1)) * (width - paddingLeft - paddingRight);
                const y = height - paddingBottom - ((d.expense - minVal) / (maxVal - minVal)) * (height - paddingTop - paddingBottom);
                return `${x},${y}`;
              });
              const pathExpenseD = `M ${pointsExpense.join(' L ')}`;

              const totalIncomePeriod = dataset[dataset.length - 1].income;
              const totalExpensePeriod = dataset[dataset.length - 1].expense;
              const netPeriod = totalIncomePeriod - totalExpensePeriod;

              return (
                <div>
                  {/* Tab 1: Line Chart */}
                  <div style={{ display: chartTab === 'trend' ? 'block' : 'none' }}>
                    {/* Legend */}
                    <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '12px', marginBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success, #10b981)' }} />
                        <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>Pemasukan</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--danger, #ef4444)' }} />
                        <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>Pengeluaran</span>
                      </div>
                    </div>

                    {/* Chart Area */}
                    <div style={{ position: 'relative', width: '100%', height: `${height}px`, marginLeft: '-4px' }}>
                      {/* Tooltip */}
                      {hoveredPoint && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '8px',
                            left: `${getTooltipX(dataset, paddingLeft, paddingRight, width)}%`,
                            transform: 'translateX(-50%)',
                            background: 'rgba(15, 23, 42, 0.95)',
                            color: '#fff',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
                            pointerEvents: 'none',
                            zIndex: 10,
                            whiteSpace: 'nowrap',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            gap: '3px'
                          }}
                        >
                          <span style={{ opacity: 0.7, fontSize: '9px', alignSelf: 'center', marginBottom: '2px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{hoveredPoint.dateStr}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#10b981', fontSize: '10px' }}>●</span>
                            <span>Masuk: Rp {hoveredPoint.income.toLocaleString('id-ID')}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#ef4444', fontSize: '10px' }}>●</span>
                            <span>Keluar: Rp {hoveredPoint.expense.toLocaleString('id-ID')}</span>
                          </div>
                        </div>
                      )}

                      <svg
                        width="100%"
                        height="100%"
                        viewBox={`0 0 ${width} ${height}`}
                        preserveAspectRatio="xMidYMid meet"
                        style={{ overflow: 'visible', cursor: 'crosshair' }}
                        onMouseMove={(e) => handleMouseMove(e, dataset, paddingLeft, paddingRight, width)}
                        onMouseLeave={handleMouseLeave}
                      >
                        <defs>
                          <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10b981" stopOpacity="0.12" />
                            <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                          </linearGradient>
                          <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.12" />
                            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Grid Lines */}
                        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
                          const y = paddingTop + ratio * (height - paddingTop - paddingBottom);
                          const val = maxVal - ratio * (maxVal - minVal);
                          return (
                            <g key={i}>
                              <line
                                x1={paddingLeft}
                                y1={y}
                                x2={width - paddingRight}
                                y2={y}
                                stroke="#e5e7eb"
                                strokeDasharray="3 3"
                                strokeWidth="0.75"
                              />
                              {(i === 0 || i === 2 || i === 4) && (
                                <text
                                  x={paddingLeft - 6}
                                  y={y + 3.5}
                                  textAnchor="end"
                                  fill="var(--text-muted)"
                                  style={{ fontSize: '9px', fontFamily: 'inherit' }}
                                >
                                  {formatYLabel(val)}
                                </text>
                              )}
                            </g>
                          );
                        })}

                        {/* Income Area Fill */}
                        <path
                          d={`${pathIncomeD} L ${paddingLeft + ((dataset.length - 1) / (dataset.length - 1)) * (width - paddingLeft - paddingRight)},${height - paddingBottom} L ${paddingLeft},${height - paddingBottom} Z`}
                          fill="url(#incomeGrad)"
                        />

                        {/* Expense Area Fill */}
                        <path
                          d={`${pathExpenseD} L ${paddingLeft + ((dataset.length - 1) / (dataset.length - 1)) * (width - paddingLeft - paddingRight)},${height - paddingBottom} L ${paddingLeft},${height - paddingBottom} Z`}
                          fill="url(#expenseGrad)"
                        />

                        {/* Line Path Income */}
                        <path d={pathIncomeD} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

                        {/* Line Path Expense */}
                        <path d={pathExpenseD} fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

                        {/* Hover Interaction Elements */}
                        {hoveredPoint && (() => {
                          const hoveredX = paddingLeft + (hoveredPoint.index / (dataset.length - 1)) * (width - paddingLeft - paddingRight);
                          const hoveredYIncome = height - paddingBottom - ((hoveredPoint.income - minVal) / (maxVal - minVal)) * (height - paddingTop - paddingBottom);
                          const hoveredYExpense = height - paddingBottom - ((hoveredPoint.expense - minVal) / (maxVal - minVal)) * (height - paddingTop - paddingBottom);
                          return (
                            <g>
                              <line
                                x1={hoveredX} y1={paddingTop}
                                x2={hoveredX} y2={height - paddingBottom}
                                stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3 3"
                              />
                              {/* Income dots */}
                              <circle cx={hoveredX} cy={hoveredYIncome} r="5" fill="#10b981" opacity="0.25" />
                              <circle cx={hoveredX} cy={hoveredYIncome} r="3" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                              {/* Expense dots */}
                              <circle cx={hoveredX} cy={hoveredYExpense} r="5" fill="#ef4444" opacity="0.25" />
                              <circle cx={hoveredX} cy={hoveredYExpense} r="3" fill="#ef4444" stroke="#fff" strokeWidth="1.5" />
                            </g>
                          );
                        })()}

                        {/* X Axis Labels */}
                        {(() => {
                          const indices = [];
                          if (dataset.length <= 6) {
                            for (let i = 0; i < dataset.length; i++) indices.push(i);
                          } else {
                            indices.push(0);
                            indices.push(Math.floor(dataset.length * 0.25));
                            indices.push(Math.floor(dataset.length * 0.5));
                            indices.push(Math.floor(dataset.length * 0.75));
                            indices.push(dataset.length - 1);
                          }
                          return indices.map(idx => {
                            const item = dataset[idx];
                            if (!item) return null;
                            const x = paddingLeft + (idx / (dataset.length - 1)) * (width - paddingLeft - paddingRight);
                            return (
                              <text
                                key={idx}
                                x={x}
                                y={height - 8}
                                textAnchor="middle"
                                fill="var(--text-muted)"
                                style={{ fontSize: '9px' }}
                              >
                                {item.label}
                              </text>
                            );
                          });
                        })()}
                      </svg>
                    </div>

                    {/* Summary Stats Row */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr 1fr',
                      gap: '8px',
                      marginTop: '14px',
                      background: '#f8fafc',
                      padding: '14px 12px',
                      borderRadius: '12px',
                      border: '1px solid #f1f5f9'
                    }}>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', fontWeight: 500 }}>Pemasukan</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#10b981' }}>
                          Rp {totalIncomePeriod.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', fontWeight: 500 }}>Pengeluaran</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#ef4444' }}>
                          Rp {totalExpensePeriod.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px', fontWeight: 500 }}>Selisih</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: netPeriod >= 0 ? '#10b981' : '#ef4444' }}>
                          {netPeriod >= 0 ? '+' : ''}Rp {netPeriod.toLocaleString('id-ID')}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Tab 2: Category Stats */}
                  {(() => {
                    const typeTransactions = filteredTransactions.filter(t => t.type === categoryStatFilter);
                    const totalAmount = typeTransactions.reduce((acc, t) => acc + Number(t.amount), 0);

                    let catData = [];
                    if (totalAmount > 0) {
                      const grouped = {};
                      typeTransactions.forEach(t => {
                        const cat = getCategoryName(t) || 'Lainnya';
                        grouped[cat] = (grouped[cat] || 0) + Number(t.amount);
                      });
                      catData = Object.keys(grouped).map(cat => ({
                        name: cat,
                        amount: grouped[cat],
                        percentage: (grouped[cat] / totalAmount) * 100
                      })).sort((a, b) => b.amount - a.amount);
                    }

                    return (
                      <div style={{ display: chartTab === 'category' ? 'block' : 'none', marginTop: '16px' }}>
                        {catData.length === 0 ? (
                          <div className="text-center text-muted" style={{ fontSize: '13px', padding: '16px 0' }}>
                            Belum ada data kategori untuk periode ini.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            {catData.map((item, idx) => (
                              <div key={idx}>
                                <div className="flex justify-between items-end mb-2">
                                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{item.name}</div>
                                  <div style={{ fontSize: '13px', fontWeight: 700, color: categoryStatFilter === 'expense' ? '#ef4444' : '#10b981' }}>
                                    Rp {item.amount.toLocaleString('id-ID')}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <div style={{ flex: 1, height: '8px', background: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                                    <div
                                      style={{
                                        height: '100%',
                                        width: `${item.percentage}%`,
                                        background: categoryStatFilter === 'expense' ? '#ef4444' : '#10b981',
                                        borderRadius: '4px',
                                        transition: 'width 0.5s cubic-bezier(0.4, 0, 0.2, 1)'
                                      }}
                                    />
                                  </div>
                                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', width: '32px', textAlign: 'right' }}>
                                    {item.percentage.toFixed(0)}%
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })()
          )}
        </div>
      )}

      <div className="mb-5" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="flex" style={{ gap: '8px', alignItems: 'stretch' }}>
          <div ref={filterDropdownRef} style={{ position: 'relative', flex: filterType === 'month' || filterType === 'semi_month' ? 1.18 : 1, minWidth: 0 }}>
            <button
              type="button"
              className="input-field"
              onClick={() => setShowFilterDropdown((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={showFilterDropdown}
              style={{
                width: '100%',
                height: '44px',
                padding: '0 10px 0 12px',
                fontSize: '13.5px',
                fontWeight: 500,
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px',
                cursor: 'pointer',
                textAlign: 'left',
                borderColor: showFilterDropdown ? 'var(--primary)' : '#e5e7eb',
                boxShadow: showFilterDropdown ? '0 0 0 3px rgba(79, 70, 229, 0.15)' : '0 1px 2px rgba(0,0,0,0.03)',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {filterType === 'day'
                  ? 'Harian'
                  : filterType === 'semi_month'
                    ? 'Semi-Bulanan'
                    : filterType === 'month'
                      ? 'Bulanan'
                      : filterType === 'year'
                        ? 'Tahunan'
                        : 'Pilih Range'}
              </span>
              <ChevronDown
                size={15}
                style={{
                  flexShrink: 0,
                  color: 'var(--text-main)',
                  transform: showFilterDropdown ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s ease',
                }}
              />
            </button>

            {showSemiMonthNewBadge && !showFilterDropdown && (
              <span
                style={{
                  position: 'absolute',
                  top: '-7px',
                  right: '8px',
                  background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                  color: '#ffffff',
                  fontSize: '9px',
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: '999px',
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  boxShadow: '0 2px 6px rgba(79, 70, 229, 0.35)',
                  pointerEvents: 'none',
                  lineHeight: 1.15,
                }}
              >
                NEW
              </span>
            )}

            {showFilterDropdown && (
              <div
                role="listbox"
                className="animate-fade-in"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  minWidth: '205px',
                  width: '100%',
                  background: '#ffffff',
                  borderRadius: '14px',
                  border: '1px solid #e5e7eb',
                  boxShadow: '0 12px 30px rgba(15, 23, 42, 0.14)',
                  padding: '6px',
                  zIndex: 40,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                }}
              >
                {[
                  { value: 'day', label: 'Harian' },
                  { value: 'semi_month', label: 'Semi-Bulanan', showNew: showSemiMonthNewBadge },
                  { value: 'month', label: 'Bulanan' },
                  { value: 'year', label: 'Tahunan' },
                  { value: 'range', label: 'Pilih Range' },
                ].map((opt) => {
                  const isSelected = filterType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelectFilterType(opt.value)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: 'none',
                        background: isSelected ? '#eef2ff' : 'transparent',
                        color: isSelected ? 'var(--primary)' : 'var(--text-main)',
                        fontSize: '13.5px',
                        fontWeight: isSelected ? 600 : 500,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        textAlign: 'left',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <span>{opt.label}</span>
                        {opt.showNew && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                              color: '#ffffff',
                              fontSize: '9.5px',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '999px',
                              letterSpacing: '0.05em',
                              textTransform: 'uppercase',
                              lineHeight: 1.2,
                            }}
                          >
                            NEW
                          </span>
                        )}
                      </span>
                      {isSelected && <Check size={15} color="var(--primary)" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {(filterType === 'month' || filterType === 'semi_month') && (
            <>
              <select
                className="input-field"
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '44px',
                  padding: '0 28px 0 12px',
                  fontSize: '13.5px',
                  fontWeight: 500,
                  borderRadius: '12px',
                  backgroundPosition: 'right 10px center',
                  backgroundSize: '15px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
                value={selectedDate.getMonth()}
                onChange={(e) => {
                  const newDate = new Date(selectedDate.getFullYear(), Number(e.target.value), 1);
                  setSelectedDate(newDate);
                }}
              >
                {['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map((name, i) => (
                  <option key={i} value={i}>{name}</option>
                ))}
              </select>
              <select
                className="input-field"
                style={{
                  width: '84px',
                  flexShrink: 0,
                  height: '44px',
                  padding: '0 26px 0 11px',
                  fontSize: '13.5px',
                  fontWeight: 500,
                  borderRadius: '12px',
                  backgroundPosition: 'right 8px center',
                  backgroundSize: '15px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
                value={selectedDate.getFullYear()}
                onChange={(e) => {
                  const newDate = new Date(Number(e.target.value), selectedDate.getMonth(), 1);
                  setSelectedDate(newDate);
                }}
              >
                {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i).map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </>
          )}

          {filterType === 'year' && (
            <select
              className="input-field"
              style={{
                flex: 1,
                height: '44px',
                padding: '0 28px 0 12px',
                fontSize: '13.5px',
                fontWeight: 500,
                borderRadius: '12px',
                backgroundPosition: 'right 10px center',
                backgroundSize: '15px',
                boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
              }}
              value={selectedDate.getFullYear()}
              onChange={(e) => {
                const newDate = new Date(selectedDate);
                newDate.setFullYear(Number(e.target.value));
                setSelectedDate(newDate);
              }}
            >
              {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i).map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          )}

          {filterType === 'day' && (
            <input
              type="date"
              className="input-field"
              style={{
                flex: 1,
                height: '44px',
                padding: '0 12px',
                fontSize: '13.5px',
                fontWeight: 500,
                borderRadius: '12px',
                boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
              }}
              value={format(selectedDate, 'yyyy-MM-dd')}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDate(new Date(e.target.value));
                }
              }}
            />
          )}
        </div>

        {filterType === 'semi_month' && (() => {
          const { daysInMonth } = getSemiMonthRange(selectedDate, semiPeriod);
          const shortMonth = format(selectedDate, 'MMM', { locale: id });
          const periods = [
            { id: 1, label: `1 – 15 ${shortMonth}` },
            { id: 2, label: `16 – ${daysInMonth} ${shortMonth}` },
          ];
          return (
            <div
              className="flex animate-fade-in"
              style={{ gap: '8px' }}
            >
              {periods.map((p) => {
                const isActive = semiPeriod === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSemiPeriod(p.id)}
                    style={{
                      flex: 1,
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '12px',
                      border: isActive ? '1.5px solid var(--primary)' : '1.5px solid #e5e7eb',
                      background: isActive
                        ? 'linear-gradient(135deg, var(--primary) 0%, #4338ca 100%)'
                        : '#ffffff',
                      color: isActive ? '#ffffff' : 'var(--text-muted)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '7px',
                      boxShadow: isActive
                        ? '0 4px 12px rgba(79, 70, 229, 0.25)'
                        : '0 1px 2px rgba(0, 0, 0, 0.03)',
                      transition: 'all 0.2s ease',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Calendar size={14} style={{ opacity: isActive ? 0.95 : 0.7 }} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {filterType === 'range' && (
          <div className="flex animate-fade-in" style={{ gap: '8px' }}>
            <input
              type="date"
              className="input-field"
              style={{ flex: 1, height: '42px', padding: '0 12px', fontSize: '13px', borderRadius: '12px' }}
              value={dateRange.start}
              onChange={(e) => setDateRange(prev => ({ ...prev, start: e.target.value }))}
            />
            <input
              type="date"
              className="input-field"
              style={{ flex: 1, height: '42px', padding: '0 12px', fontSize: '13px', borderRadius: '12px' }}
              value={dateRange.end}
              onChange={(e) => setDateRange(prev => ({ ...prev, end: e.target.value }))}
            />
          </div>
        )}
      </div>

      <div className="flex justify-between items-center mb-4 mt-2">
        <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Riwayat Transaksi</h3>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <select
            value={txFilter}
            onChange={(e) => setTxFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              fontSize: '13px',
              fontWeight: 600,
              borderRadius: '10px',
              border: '1.5px solid #e5e7eb',
              background: '#fff',
              color: 'var(--text-main)',
              cursor: 'pointer',
              outline: 'none',
              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
              transition: 'border-color 0.2s'
            }}
            onFocus={(e) => e.target.style.borderColor = 'var(--primary)'}
            onBlur={(e) => e.target.style.borderColor = '#e5e7eb'}
          >
            <option value="all">Semua</option>
            <option value="income">Pemasukan</option>
            <option value="expense">Pengeluaran</option>
          </select>
          <button
            onClick={handleDownloadReport}
            disabled={isDownloading}
            title="Download Laporan"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '8px 12px',
              borderRadius: '10px',
              border: '1.5px solid #e5e7eb',
              background: isDownloading ? '#f3f4f6' : '#fff',
              color: isDownloading ? 'var(--text-muted)' : 'var(--primary)',
              fontWeight: 600,
              fontSize: '13px',
              cursor: isDownloading ? 'not-allowed' : 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
              transition: 'all 0.2s',
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={(e) => { if (!isDownloading) { e.currentTarget.style.background = '#eef2ff'; e.currentTarget.style.borderColor = 'var(--primary)'; } }}
            onMouseLeave={(e) => { if (!isDownloading) { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#e5e7eb'; } }}
          >
            {isDownloading
              ? <Loader2 size={14} className="animate-spin" />
              : <Download size={14} />}
            <span style={{ display: 'none' }} className="sm-show">Unduh</span>
          </button>
        </div>
      </div>

      {/* Hidden Report Table for html2canvas */}
      <div
        ref={reportTableRef}
        style={{
          position: 'absolute',
          left: '-9999px',
          top: 0,
          width: '640px',
          background: '#ffffff',
          fontFamily: 'Inter, system-ui, sans-serif',
          padding: '32px',
          boxSizing: 'border-box',
        }}
      >
        {/* Report Header */}
        <div style={{ marginBottom: '24px', borderBottom: '2px solid #4f46e5', paddingBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: '#4f46e5', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>Laporan Keuangan</div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#111827', lineHeight: 1.2 }}>
                {txFilter === 'all' ? 'Semua Transaksi' : txFilter === 'income' ? 'Pemasukan' : 'Pengeluaran'}
              </div>
              <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>{getFilterLabel()}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '4px' }}>Dicetak pada</div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#374151' }}>
                {format(new Date(), 'dd MMM yyyy, HH:mm', { locale: id })}
              </div>
            </div>
          </div>
        </div>

        {/* Summary Row */}
        <div style={{ display: 'grid', gridTemplateColumns: txFilter === 'all' ? '1fr 1fr 1fr' : '1fr 1fr', gap: '12px', marginBottom: '24px' }}>
          {(txFilter === 'all' || txFilter === 'income') && (
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '12px 16px' }}>
              <div style={{ fontSize: '10px', fontWeight: 600, color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Total Pemasukan</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#15803d' }}>Rp {totalIncome.toLocaleString('id-ID')}</div>
            </div>
          )}
          {(txFilter === 'all' || txFilter === 'expense') && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '12px 16px' }}>
              <div style={{ fontSize: '10px', fontWeight: 600, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Total Pengeluaran</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#b91c1c' }}>Rp {totalExpense.toLocaleString('id-ID')}</div>
            </div>
          )}
          {txFilter === 'all' && (
            <div style={{ background: balance >= 0 ? '#eff6ff' : '#fff7ed', border: `1px solid ${balance >= 0 ? '#bfdbfe' : '#fed7aa'}`, borderRadius: '10px', padding: '12px 16px' }}>
              <div style={{ fontSize: '10px', fontWeight: 600, color: balance >= 0 ? '#1d4ed8' : '#c2410c', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Saldo Bersih</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: balance >= 0 ? '#1e40af' : '#ea580c' }}>{balance >= 0 ? '+' : ''}Rp {balance.toLocaleString('id-ID')}</div>
            </div>
          )}
        </div>

        {/* Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: '#f9fafb' }}>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>No</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>Tanggal</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>Kategori</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>Catatan</th>
              {txFilter === 'all' && <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>Tipe</th>}
              <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#374151', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid #e5e7eb' }}>Nominal</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransactions
              .filter(t => txFilter === 'all' ? true : t.type === txFilter)
              .map((t, idx) => (
                <tr key={t.id} style={{ background: idx % 2 === 0 ? '#ffffff' : '#f9fafb' }}>
                  <td style={{ padding: '10px 12px', color: '#9ca3af', borderBottom: '1px solid #f3f4f6', fontWeight: 500 }}>{idx + 1}</td>
                  <td style={{ padding: '10px 12px', color: '#374151', borderBottom: '1px solid #f3f4f6', whiteSpace: 'nowrap' }}>{format(new Date(t.date), 'dd MMM yyyy', { locale: id })}</td>
                  <td style={{ padding: '10px 12px', color: '#111827', borderBottom: '1px solid #f3f4f6', fontWeight: 600 }}>{getCategoryName(t)}</td>
                  <td style={{ padding: '10px 12px', color: '#6b7280', borderBottom: '1px solid #f3f4f6', maxWidth: '160px' }}>{t.note || '—'}</td>
                  {txFilter === 'all' && (
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid #f3f4f6', textAlign: 'center' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '20px',
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        background: t.type === 'income' ? '#d1fae5' : '#fee2e2',
                        color: t.type === 'income' ? '#065f46' : '#991b1b'
                      }}>
                        {t.type === 'income' ? 'Masuk' : 'Keluar'}
                      </span>
                    </td>
                  )}
                  <td style={{ padding: '10px 12px', borderBottom: '1px solid #f3f4f6', textAlign: 'right', fontWeight: 700, color: t.type === 'income' ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                    {t.type === 'income' ? '+' : '-'} Rp {Number(t.amount).toLocaleString('id-ID')}
                  </td>
                </tr>
              ))
            }
          </tbody>
          <tfoot>
            <tr style={{ background: '#f3f4f6' }}>
              <td colSpan={txFilter === 'all' ? 5 : 4} style={{ padding: '12px', fontWeight: 700, color: '#374151', fontSize: '13px', borderTop: '2px solid #e5e7eb' }}>Total ({filteredTransactions.filter(t => txFilter === 'all' ? true : t.type === txFilter).length} transaksi)</td>
              <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: txFilter === 'expense' ? '#dc2626' : '#16a34a', fontSize: '14px', borderTop: '2px solid #e5e7eb', whiteSpace: 'nowrap' }}>
                {txFilter === 'expense'
                  ? `- Rp ${totalExpense.toLocaleString('id-ID')}`
                  : txFilter === 'income'
                    ? `+ Rp ${totalIncome.toLocaleString('id-ID')}`
                    : `Rp ${balance.toLocaleString('id-ID')}`
                }
              </td>
            </tr>
          </tfoot>
        </table>

        {/* Footer */}
        <div style={{ marginTop: '20px', paddingTop: '12px', borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '10px', color: '#d1d5db' }}>myFeeNotes — Laporan Keuangan Pribadi</div>
          <div style={{ fontSize: '10px', color: '#d1d5db' }}>{user?.email}</div>
        </div>
      </div>

      <div className="mb-4 animate-slide-up">
        <input
          type="text"
          className="input-field"
          placeholder="Cari Transaksi..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ width: '100%', padding: '12px', fontSize: '14px', borderRadius: '12px', boxSizing: 'border-box' }}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {filteredTransactions
          .filter(t => txFilter === 'all' ? true : t.type === txFilter)
          .filter(t => {
            if (!searchQuery) return true;
            const q = searchQuery.toLowerCase();
            return (
              (t.category?.toLowerCase() || '').includes(q) ||
              (t.note?.toLowerCase() || '').includes(q) ||
              t.amount?.toString().includes(q)
            );
          }).length === 0 ? (
          <div className="text-center text-muted mt-4 p-4 glass-card">
            {searchQuery ? 'Pencarian tidak ditemukan' :
              txFilter === 'all' ? 'Belum ada transaksi di periode ini' :
                txFilter === 'income' ? 'Belum ada pemasukan di periode ini' : 'Belum ada pengeluaran di periode ini'}
          </div>
        ) : (
          filteredTransactions
            .filter(t => txFilter === 'all' ? true : t.type === txFilter)
            .filter(t => {
              if (!searchQuery) return true;
              const q = searchQuery.toLowerCase();
              return (
                (getCategoryName(t).toLowerCase() || '').includes(q) ||
                (t.note?.toLowerCase() || '').includes(q) ||
                t.amount?.toString().includes(q)
              );
            })
            .map((t, index) => (
              <div
                key={t.id}
                onClick={() => setSelectedTransaction(t)}
                className="glass-card flex items-center justify-between animate-slide-up"
                style={{
                  padding: '18px',
                  animationDelay: `${index * 0.05}s`,
                  cursor: 'pointer',
                  transition: 'transform 0.2s, box-shadow 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.06)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'none';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <div className="flex items-center gap-4">
                  <div style={{
                    background: t.type === 'income' ? '#d1fae5' : '#fee2e2',
                    padding: '12px',
                    borderRadius: '16px'
                  }}>
                    {t.type === 'income' ? <ArrowDownCircle size={24} color="var(--success)" /> : <ArrowUpCircle size={24} color="var(--danger)" />}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                    <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text-main)', lineHeight: '1.2' }}>{getCategoryName(t)}</div>
                    <div className="text-muted" style={{ fontSize: '13px', lineHeight: '1.2' }}>
                      {format(new Date(t.date), 'dd MMM yyyy', { locale: id })}
                    </div>
                    {t.note && (
                      <div className="text-muted" style={{ fontSize: '12px', marginTop: '2px', color: 'var(--text-muted)', opacity: 0.85, lineHeight: '1.2' }}>
                        {t.note}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ fontWeight: 700, fontSize: '15px', color: t.type === 'income' ? 'var(--success)' : 'var(--text-main)' }}>
                  {t.type === 'income' ? '+' : '-'} Rp {Number(t.amount).toLocaleString('id-ID')}
                </div>
              </div>
            ))
        )}
      </div>

      {selectedTransaction && createPortal(
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)', zIndex: 9999,
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center'
          }}
          onClick={(e) => { if (e.target === e.currentTarget) { setSelectedTransaction(null); setIsEditing(false); } }}
        >
          {showConfirmDelete && (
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
                <h4 style={{ fontWeight: 700, fontSize: '17px', marginBottom: '8px' }}>Hapus Transaksi?</h4>
                <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
                  Catatan keuangan ini akan dihapus permanen.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmDelete(false)}
                    style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1.5px solid #e5e7eb', background: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '15px' }}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTransaction(selectedTransaction.id)}
                    style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: 'var(--danger)', color: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '15px' }}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            </div>
          )}

          <div
            className="animate-slide-up"
            style={{
              background: '#fff', width: '100%', maxWidth: '500px',
              borderTopLeftRadius: '24px', borderTopRightRadius: '24px',
              padding: '24px', maxHeight: '85vh', overflowY: 'auto'
            }}
          >
            {isEditing ? (
              <form onSubmit={handleUpdateTransaction}>
                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                  <h3 style={{ fontSize: '18px', fontWeight: 700 }}>Edit Transaksi</h3>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Nominal */}
                <div className="input-group">
                  <label>Nominal (Rp)</label>
                  <input
                    type="number"
                    className="input-field"
                    placeholder="0"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    required
                    min="1"
                    style={{ fontSize: '24px', fontWeight: 600, padding: '16px' }}
                  />
                </div>

                {/* Kategori Dropdown Dinamis */}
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
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    required
                  >
                    <option value="" disabled>Pilih Kategori</option>
                    {categories[selectedTransaction.type]?.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                {/* Tanggal */}
                <div className="input-group">
                  <label>Tanggal</label>
                  <input
                    type="date"
                    className="input-field"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                  />
                </div>

                {/* Catatan */}
                <div className="input-group">
                  <label>Catatan (Opsional)</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Tulis catatan..."
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                  />
                </div>

                {/* Bukti Foto */}
                <div className="input-group">
                  <label>Bukti Foto (Opsional)</label>
                  {!editImagePreview ? (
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
                        Ketuk untuk unggah foto nota baru
                      </span>
                    </div>
                  ) : (
                    <div style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                      <img src={editImagePreview} alt="Preview" style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '200px', objectFit: 'cover' }} />
                      <button
                        type="button"
                        onClick={removeEditImage}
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
                    onChange={handleEditImageChange}
                    style={{ display: 'none' }}
                  />
                </div>

                {/* Actions */}
                <div className="flex gap-2 mt-6">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    style={{ flex: 1, padding: '14px', borderRadius: '14px', border: '1.5px solid #e5e7eb', background: '#fff', fontWeight: 600, fontSize: '15px', cursor: 'pointer' }}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={editLoading || !editAmount}
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '14px', borderRadius: '14px', fontSize: '15px', cursor: 'pointer' }}
                  >
                    {editLoading ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                  <h3 style={{ fontSize: '18px', fontWeight: 700 }}>Detail Transaksi</h3>
                  <button
                    onClick={() => setSelectedTransaction(null)}
                    style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Amount & Type Banner */}
                <div style={{
                  textAlign: 'center',
                  padding: '24px 16px',
                  borderRadius: '20px',
                  background: selectedTransaction.type === 'income' ? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)' : 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
                  color: selectedTransaction.type === 'income' ? 'var(--success)' : 'var(--danger)',
                  marginBottom: '24px'
                }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.8 }}>
                    {selectedTransaction.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                  <h2 style={{ fontSize: '32px', fontWeight: 800, marginTop: '8px', marginBottom: 0 }}>
                    {selectedTransaction.type === 'income' ? '+' : '-'} Rp {Number(selectedTransaction.amount).toLocaleString('id-ID')}
                  </h2>
                </div>

                {/* Info Grid */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ background: '#f3f4f6', padding: '10px', borderRadius: '12px' }}>
                      <Tag size={18} color="var(--text-muted)" />
                    </div>
                    <div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Kategori</div>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{getCategoryName(selectedTransaction)}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ background: '#f3f4f6', padding: '10px', borderRadius: '12px' }}>
                      <Calendar size={18} color="var(--text-muted)" />
                    </div>
                    <div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Tanggal</div>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                        {format(new Date(selectedTransaction.date), 'dd MMMM yyyy HH:mm', { locale: id })}
                      </div>
                    </div>
                  </div>

                  {selectedTransaction.note && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ background: '#f3f4f6', padding: '10px', borderRadius: '12px' }}>
                        <FileText size={18} color="var(--text-muted)" />
                      </div>
                      <div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Catatan</div>
                        <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{selectedTransaction.note}</div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bukti Foto */}
                {selectedTransaction.imageUrl && (
                  <div style={{ marginBottom: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                      <ImageIcon size={18} color="var(--text-muted)" />
                      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>Bukti Transaksi</span>
                    </div>
                    <div style={{ borderRadius: '16px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                      <img
                        src={selectedTransaction.imageUrl}
                        alt="Bukti Foto"
                        style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '300px', objectFit: 'contain', background: '#f9fafb' }}
                      />
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    type="button"
                    onClick={() => startEditing(selectedTransaction)}
                    style={{
                      flex: 1, padding: '14px', borderRadius: '14px', border: 'none',
                      background: 'var(--primary)', color: '#fff', fontWeight: 600,
                      fontSize: '15px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                      boxShadow: '0 4px 12px rgba(79, 70, 229, 0.2)'
                    }}
                  >
                    <Edit size={18} />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConfirmDelete(true)}
                    style={{
                      flex: 1, padding: '14px', borderRadius: '14px', border: 'none',
                      background: '#fee2e2', color: 'var(--danger)', fontWeight: 600,
                      fontSize: '15px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                      transition: 'background 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = '#fca5a5'}
                    onMouseLeave={(e) => e.currentTarget.style.background = '#fee2e2'}
                  >
                    <Trash2 size={18} />
                    Hapus
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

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
                Kelola Kategori {selectedTransaction?.type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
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
              {categories[selectedTransaction?.type]?.map(c => (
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
                          <Edit size={16} />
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
              {categories[selectedTransaction?.type]?.length === 0 && (
                <div className="text-center text-muted" style={{ padding: '24px' }}>Belum ada kategori</div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
