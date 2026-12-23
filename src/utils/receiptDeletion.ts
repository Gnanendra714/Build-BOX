export interface ReceiptDeletionProduct {
  id: string;
  receiptStoragePath: string;
  receiptLocalId: string;
}

export interface ReceiptDeletionRow {
  id: string;
  product_id: string;
  user_id: string;
  storage_path: string | null;
  file_path: string | null;
}

export interface ReceiptDeletionPlan {
  productId: string;
  userId: string;
  receiptIds: string[];
  storagePaths: string[];
  localId: string;
}

export interface ReceiptDeletionActions {
  removeAsset(storagePath: string, localId: string): Promise<void>;
  clearProductReceipt?(productId: string, userId: string): Promise<void>;
  deleteReceiptRow(
    receiptId: string,
    productId: string,
    userId: string,
  ): Promise<void>;
  deleteWarrantyRows?(productId: string, userId: string): Promise<void>;
  deleteProductRow?(productId: string, userId: string): Promise<void>;
}

function isOwnedStoragePath(storagePath: string, userId: string): boolean {
  const segments = storagePath.split("/");
  return (
    segments.length >= 2 &&
    segments[0] === userId &&
    segments.every(
      (segment) => segment !== "" && segment !== "." && segment !== "..",
    )
  );
}

export function createReceiptDeletionPlan(
  product: ReceiptDeletionProduct,
  userId: string,
  receiptRows: ReceiptDeletionRow[],
): ReceiptDeletionPlan {
  const associatedRows = receiptRows.filter(
    (row) => row.product_id === product.id && row.user_id === userId,
  );
  const receiptIds = [...new Set(associatedRows.map((row) => row.id))];
  const storagePaths = new Set<string>();

  for (const row of associatedRows) {
    const storagePath = row.storage_path || row.file_path || "";
    if (storagePath) storagePaths.add(storagePath);
  }
  if (product.receiptStoragePath) {
    storagePaths.add(product.receiptStoragePath);
  }

  for (const storagePath of storagePaths) {
    if (!isOwnedStoragePath(storagePath, userId)) {
      throw new Error("Receipt storage path is outside the authenticated user's folder.");
    }
  }

  return {
    productId: product.id,
    userId,
    receiptIds,
    storagePaths: [...storagePaths],
    localId: product.receiptLocalId,
  };
}

export async function deleteReceiptWithActions(
  plan: ReceiptDeletionPlan,
  actions: ReceiptDeletionActions,
): Promise<void> {
  for (const storagePath of plan.storagePaths) {
    await actions.removeAsset(storagePath, "");
  }
  if (plan.localId) {
    await actions.removeAsset("", plan.localId);
  }
  if (!actions.clearProductReceipt) {
    throw new Error("Product receipt cleanup action is required.");
  }
  await actions.clearProductReceipt(plan.productId, plan.userId);
  for (const receiptId of plan.receiptIds) {
    await actions.deleteReceiptRow(receiptId, plan.productId, plan.userId);
  }
}

export async function deleteProductWithReceiptActions(
  plan: ReceiptDeletionPlan,
  actions: ReceiptDeletionActions,
): Promise<void> {
  for (const storagePath of plan.storagePaths) {
    await actions.removeAsset(storagePath, "");
  }
  if (plan.localId) {
    await actions.removeAsset("", plan.localId);
  }
  for (const receiptId of plan.receiptIds) {
    await actions.deleteReceiptRow(receiptId, plan.productId, plan.userId);
  }
  if (!actions.deleteWarrantyRows) {
    throw new Error("Warranty deletion action is required.");
  }
  await actions.deleteWarrantyRows(plan.productId, plan.userId);
  if (!actions.deleteProductRow) {
    throw new Error("Product deletion action is required.");
  }
  await actions.deleteProductRow(plan.productId, plan.userId);
}
