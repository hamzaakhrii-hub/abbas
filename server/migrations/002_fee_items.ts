// Fee heads (e.g. Tuition, Admission, Exam, Transport) stored per fee record as a JSON array of { label, amount }.
export default `
ALTER TABLE fee_records ADD COLUMN items TEXT NOT NULL DEFAULT '[]';
`;
