import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase';

interface BulkStudentImportProps {
  instituteId: number;
  className: string;
  onImportSuccess: (newStudents: any[]) => void;
}

interface PendingImportState {
  newStudents: any[];
  duplicates: any[];
}

export default function BulkStudentImport({
  instituteId,
  className,
  onImportSuccess,
}: BulkStudentImportProps) {
  const [importing, setImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImportState | null>(null);
  const [selectedDupIndices, setSelectedDupIndices] = useState<number[]>([]);

  const generateStudentId = (classNum: string | number, rollNum: string) => {
    const classPart = String(classNum).replace(/\D/g, '').padStart(2, '0');
    const rollPart = String(rollNum).trim().padStart(3, '0');
    return `S${classPart}${rollPart}`;
  };

  const cleanHeader = (val: any) =>
    String(val || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  const isNameHeader = (h: string) =>
    h === 'name' ||
    h === 'studentname' ||
    h === 'fullname' ||
    h === 'candidatename' ||
    h === 'nameofstudent' ||
    (h.includes('name') &&
      !h.includes('father') &&
      !h.includes('mother') &&
      !h.includes('college') &&
      !h.includes('class'));

  const isRollHeader = (h: string) =>
    h.includes('roll') ||
    h.includes('enroll') ||
    h.includes('enrol') ||
    h === 'regno' ||
    h === 'registrationno' ||
    h === 'studentid';

  // Insert helper
  const insertStudentsToDB = async (records: any[]) => {
    if (records.length === 0) {
      alert('ℹ️ Add karne ke liye koi student select nahi hai.');
      setPendingImport(null);
      setSelectedDupIndices([]);
      return;
    }

    setImporting(true);
    const { data: inserted, error } = await supabase
      .from('campus_students')
      .insert(records)
      .select();

    setImporting(false);
    setPendingImport(null);
    setSelectedDupIndices([]);

    if (error) {
      alert('❌ Import Error: ' + error.message);
    } else if (inserted) {
      onImportSuccess(inserted);
      alert(`✅ ${inserted.length} students successfully "${className}" mein import ho gaye!`);
    }
  };

  // Toggle individual duplicate student
  const toggleDuplicate = (index: number) => {
    setSelectedDupIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  // Select / Deselect all duplicates
  const toggleAllDuplicates = () => {
    if (!pendingImport) return;
    if (selectedDupIndices.length === pendingImport.duplicates.length) {
      setSelectedDupIndices([]);
    } else {
      setSelectedDupIndices(pendingImport.duplicates.map((_, idx) => idx));
    }
  };

  // Confirm import (New + Selected Duplicates)
  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const chosenDuplicates = pendingImport.duplicates.filter((_, idx) =>
      selectedDupIndices.includes(idx)
    );
    insertStudentsToDB([...pendingImport.newStudents, ...chosenDuplicates]);
  };

  // 1. Download Sample Excel Template
  const handleDownloadSample = () => {
    const sampleData = [
      { Name: 'Rahul Verma', 'Roll Number': '2501660100001', Section: 'A', Rank: '1st' },
      { Name: 'Priya Singh', 'Roll Number': '2501660100002', Section: 'A', Rank: '2nd' },
    ];
    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Students');
    XLSX.writeFile(workbook, `${className}_Students_Template.xlsx`);
  };

  // 2. Smart Read Excel / CSV & Check Duplicates
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setPendingImport(null);
    setSelectedDupIndices([]);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];

      const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      if (rawRows.length === 0) {
        alert('❌ Excel file khali hai!');
        setImporting(false);
        e.target.value = '';
        return;
      }

      let headerRowIndex = -1;
      let nameColIdx = -1;
      let rollColIdx = -1;
      let sectionColIdx = -1;
      let rankColIdx = -1;

      const scanLimit = Math.min(rawRows.length, 15);
      for (let i = 0; i < scanLimit; i++) {
        const row = rawRows[i];
        if (!Array.isArray(row)) continue;

        let foundName = -1;
        let foundRoll = -1;
        let foundSec = -1;
        let foundRank = -1;

        row.forEach((cell, colIdx) => {
          const h = cleanHeader(cell);
          if (!h) return;
          if (foundName === -1 && isNameHeader(h)) foundName = colIdx;
          if (foundRoll === -1 && isRollHeader(h)) foundRoll = colIdx;
          if (foundSec === -1 && (h === 'section' || h === 'sec')) foundSec = colIdx;
          if (foundRank === -1 && (h === 'rank' || h === 'position')) foundRank = colIdx;
        });

        if (foundName !== -1 && foundRoll !== -1) {
          headerRowIndex = i;
          nameColIdx = foundName;
          rollColIdx = foundRoll;
          sectionColIdx = foundSec;
          rankColIdx = foundRank;
          break;
        }
      }

      if (headerRowIndex === -1) {
        alert(
          '❌ File mein Name aur Roll Number wale columns detect nahi hue. Check karein ki heading mein "Name" aur "Roll" likha ho.'
        );
        setImporting(false);
        e.target.value = '';
        return;
      }

      const { data: existingData } = await supabase
        .from('campus_students')
        .select('name, roll_number')
        .eq('institute_id', instituteId)
        .eq('class_name', className);

      const existingRolls = new Set(
        (existingData || []).map((s) => String(s.roll_number || '').trim().toLowerCase())
      );
      const existingNameRoll = new Set(
        (existingData || []).map(
          (s) =>
            `${String(s.name || '').trim().toLowerCase()}|${String(s.roll_number || '').trim().toLowerCase()}`
        )
      );

      const seenInFileRolls = new Set<string>();
      const newStudents: any[] = [];
      const duplicates: any[] = [];

      for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
        const row = rawRows[i];
        if (!Array.isArray(row)) continue;

        const name = String(row[nameColIdx] ?? '').trim();
        const roll = String(row[rollColIdx] ?? '').trim();

        if (!name || !roll) continue;

        const section = sectionColIdx !== -1 ? String(row[sectionColIdx] ?? '').trim() || 'A' : 'A';
        const position = rankColIdx !== -1 ? String(row[rankColIdx] ?? '').trim() || '1st' : '1st';

        const studentObj = {
          institute_id: instituteId,
          name,
          roll_number: roll,
          unique_id: generateStudentId(className, roll),
          class_name: className,
          section,
          position,
        };

        const normRoll = roll.toLowerCase();
        const normKey = `${name.toLowerCase()}|${normRoll}`;

        if (
          existingRolls.has(normRoll) ||
          existingNameRoll.has(normKey) ||
          seenInFileRolls.has(normRoll)
        ) {
          duplicates.push(studentObj);
        } else {
          seenInFileRolls.add(normRoll);
          newStudents.push(studentObj);
        }
      }

      if (newStudents.length === 0 && duplicates.length === 0) {
        alert('❌ Columns mil gaye lekin koi valid student data nahi mila.');
        setImporting(false);
        e.target.value = '';
        return;
      }

      // Duplicates mile toh Popup Modal dikhayein
      if (duplicates.length > 0) {
        setPendingImport({ newStudents, duplicates });
        setImporting(false);
        e.target.value = '';
        return;
      }

      // Koi duplicate nahi → seedha insert
      await insertStudentsToDB(newStudents);
    } catch (err: any) {
      alert('❌ File read karne mein dikkat aayi: ' + (err.message || 'Invalid file'));
      setImporting(false);
    }

    e.target.value = '';
  };

  const totalToImport =
    (pendingImport?.newStudents.length || 0) + selectedDupIndices.length;

  return (
    <div>
      <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-extrabold text-emerald-950">
            📊 Bulk Import Students (Excel / CSV)
          </h4>
          <p className="text-xs text-emerald-700 mt-0.5">
            Koi bhi Excel/CSV sheet upload karein — ye <strong>Name</strong> aur <strong>Roll Number</strong> khud utha lega aur duplicates check karega.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadSample}
            className="bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold py-2 px-3.5 rounded-xl text-xs transition"
          >
            📥 Sample Excel
          </button>

          <label className="cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2 px-4 rounded-xl text-xs shadow-sm transition">
            {importing ? 'Processing...' : '📤 Upload Excel / CSV'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* DUPLICATE STUDENTS POPUP MODAL */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="p-5 bg-amber-50 border-b border-amber-200 flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-black text-amber-950">
                  ⚠️ {pendingImport.duplicates.length} Duplicate Student(s) Mile!
                </h4>
                <p className="text-xs text-amber-800 mt-1">
                  <strong>{pendingImport.newStudents.length}</strong> naye students ready hain. Niche diye gaye duplicates by default ignore honge — agar kisi ko add karna ho toh uske samne tick karein.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingImport(null);
                  setSelectedDupIndices([]);
                }}
                className="text-slate-500 hover:text-slate-800 font-bold text-lg px-1"
              >
                ✕
              </button>
            </div>

            {/* Select All Bar */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-600">
                Duplicate List ({selectedDupIndices.length} / {pendingImport.duplicates.length} selected)
              </span>
              <button
                type="button"
                onClick={toggleAllDuplicates}
                className="text-indigo-600 hover:underline font-bold"
              >
                {selectedDupIndices.length === pendingImport.duplicates.length
                  ? 'Deselect All'
                  : 'Select All Duplicates'}
              </button>
            </div>

            {/* Scrollable Duplicate List with Checkboxes */}
            <div className="p-4 overflow-y-auto flex-1 space-y-2">
              {pendingImport.duplicates.map((stu, idx) => {
                const isChecked = selectedDupIndices.includes(idx);
                return (
                  <label
                    key={idx}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      isChecked
                        ? 'bg-emerald-50 border-emerald-400'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleDuplicate(idx)}
                        className="w-4 h-4 accent-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{stu.name}</p>
                        <p className="text-xs font-mono text-slate-500">Roll: {stu.roll_number}</p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                        isChecked
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isChecked ? 'Will Add' : 'Ignored'}
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Modal Footer Buttons */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row justify-end gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => {
                  setPendingImport(null);
                  setSelectedDupIndices([]);
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || totalToImport === 0}
                onClick={handleConfirmImport}
                className="px-5 py-2.5 rounded-xl text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-sm transition"
              >
                {importing
                  ? 'Importing...'
                  : `✅ Add ${totalToImport} Student(s) (${pendingImport.newStudents.length} New + ${selectedDupIndices.length} Selected)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
