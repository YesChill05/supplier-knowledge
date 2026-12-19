export type Supplier = {
  id: string;
  name: string;
  category: string;
  region: string;
  description: string;
  tags: string;
};
export type Doc = {
  id: string;
  supplier_id: string;
  filename: string;
  name: string;
  status: string;
  count: number;
  error: string;
};
export type Hit = {
  id: string;
  name: string;
  doc_id: string;
  supplier_id: string;
  filename: string;
  body: string;
  location: string;
  page?: number;
  score?: number;
  reason?: string;
  quote?: string;
};
export type State = { suppliers: Supplier[]; docs: Doc[] };
export type RequestData = {
  query: string;
  k: number;
  supplier_id: string;
  doc_id: string;
  rerank: boolean;
};
export const examples = [
  "杭州 50 人户外团建",
  "大理亲子度假酒店",
  "成都熊猫研学活动",
];
