// Browser download helpers shared by the new handover/shift panels.
export function downloadBlob(filename, blob){
  const node = document.createElement('a');
  const url = URL.createObjectURL(blob);
  node.href = url;
  node.download = filename;
  node.hidden = true;
  document.body.append(node);
  node.click();
  node.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function downloadText(filename, text, mime = 'application/json'){
  downloadBlob(filename, new Blob([text], {type:`${mime};charset=utf-8`}));
}

export function downloadJson(filename, doc){
  downloadText(filename, JSON.stringify(doc, null, 2) + '\n', 'application/json');
}
