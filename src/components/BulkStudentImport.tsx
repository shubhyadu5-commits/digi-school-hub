import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase';

interface BulkStudentImportProps {
  instituteId: number;
  className: string;
  onImportSuccess: (newStudents: any[]) => void;
}

export default function BulkStudentImport({
  instituteId,
  className,
  onImportSuccess,
}: BulkStudentImportProps) {
  const [importing, setImporting] = useState(false);

  const generateStudentId = (classNum: string | number, rollNum: string) => {
    const classPart = String(classNum).replace(/\D/g, '').padStart(2, '0');
    const rollPart = String(rollNum).trim().padStart(3, '0');
    return `S${classPart}${rollPart}`;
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

  // 2. Read Excel / CSV & Bulk Insert into Supabase
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows: any[] = XLSX.utils.sheet_to_json(sheet);

      if (rows.length === 0) {
        alert('❌ Excel file khali hai!');
        setImporting(false);
        e.target.value = '';
        return;
      }

      const payloads: any[] = [];
      for (const row of rows) {
        const name =
          row['Name'] ||
          row['Student Name'] ||
          row['Full Name'] ||
          row['name'] ||
          '';
        const roll =
          row['Roll Number'] ||
          row['Roll No'] ||
          row['Roll'] ||
          row['roll_number'] ||
          '';
        const section = row['Section'] || row['section'] || 'A';
        const position = row['Rank'] || row['Position'] || row['position'] || '1st';

        if (!String(name).trim() || !String(roll).trim()) continue;

        const cleanRoll = String(roll).trim();
        payloads.push({
          institute_id: instituteId,
          name: String(name).trim(),
          roll_number: cleanRoll,
          unique_id: generateStudentId(className, cleanRoll),
          class_name: className,
          section: String(section).trim() || 'A',
          position: String(position).trim() || '1st',
        });
      }

      if (payloads.length === 0) {
        alert('❌ File mein "Name" aur "Roll Number" columns nahi mile. Pehle Sample Excel download karke format check karein.');
        setImporting(false);
        e.target.value = '';
        return;
      }

      const { data: inserted, error } = await supabase
        .from('campus_students')
        .insert(payloads)
        .select();

      if (error) {
        alert('❌ Import Error: ' + error.message);
      } else if (inserted) {
        onImportSuccess(inserted);
        alert(`✅ ${inserted.length} students successfully "${className}" mein import ho gaye!`);
      }
    } catch (err: any) {
      alert('❌ File read karne mein dikkat aayi: ' + (err.message || 'Invalid file'));
    }

    setImporting(false);
    e.target.value = '';
  };

  return (
    <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div>
        <h4 className="text-sm font-extrabold text-emerald-950">
          📊 Bulk Import Students (Excel / CSV)
        </h4>
        <p className="text-xs text-emerald-700 mt-0.5">
          Ek saath poori class ki Excel/CSV sheet upload karein (Columns: <strong>Name</strong>, <strong>Roll Number</strong>, Section, Rank).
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
          {importing ? 'Importing...' : '📤 Upload Excel / CSV'}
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
  );
}
