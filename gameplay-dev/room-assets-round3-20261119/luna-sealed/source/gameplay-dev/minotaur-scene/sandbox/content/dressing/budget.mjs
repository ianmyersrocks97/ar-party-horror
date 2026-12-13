export function swapBudget(objects, live, rows) {
  const bytes = object => rows.get(object.assetId)?.activeBytes || rows.get(object.assetId)?.bytes || 0;
  return {
    staged: objects.reduce((sum, object) => sum + bytes(object), 0),
    visible: [...live.values()].reduce((sum, object) => sum + bytes(object), 0),
  };
}
