// Confusion matrix dan metrik klasifikasi (kelas positif = MENANG).

export function confusionMatrix(aktual, prediksi, positif = 'MENANG') {
  let TP = 0, TN = 0, FP = 0, FN = 0;
  for (let i = 0; i < aktual.length; i++) {
    const a = aktual[i] === positif;
    const p = prediksi[i] === positif;
    if (a && p) TP++;
    else if (!a && !p) TN++;
    else if (!a && p) FP++;
    else FN++;
  }
  return { TP, TN, FP, FN };
}

const bagi = (a, b) => (b === 0 ? 0 : a / b);

export function metrik(aktual, prediksi, positif = 'MENANG') {
  const cm = confusionMatrix(aktual, prediksi, positif);
  const { TP, TN, FP, FN } = cm;
  const presisi = bagi(TP, TP + FP);
  const recall = bagi(TP, TP + FN);
  return {
    ...cm,
    n: aktual.length,
    akurasi: bagi(TP + TN, aktual.length),
    presisi,
    recall,
    f1: bagi(2 * presisi * recall, presisi + recall),
  };
}
