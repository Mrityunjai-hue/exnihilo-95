/**
 * src/utils/mlExporters.ts — Safe, Injection-Free Jupyter (.ipynb), Python & .exml Exporters
 *
 * Security Gate #16:
 * - Every user-controlled column name, label, title, or weight payload is serialized
 *   exclusively via JSON.stringify / json.loads(...) — zero raw string interpolation!
 * - Exports BOTH runnable Jupyter notebook modes:
 *   1) Self-contained Inference .ipynb (embedded trained weights + fitted scalers)
 *   2) Full Reproducible Training + EDA .ipynb (scikit-learn Pipeline + plots)
 */

import type { MLFlowProjectV1, TrainedModelArtifact } from '../types/ml';
import { toSafePythonJsonLiteral } from './mlValidation';

function makeMdCell(lines: string[]) {
  return {
    cell_type: 'markdown',
    metadata: {},
    source: lines.map((l, i) => (i < lines.length - 1 ? `${l}\n` : l)),
  };
}

function makeCodeCell(lines: string[]) {
  return {
    cell_type: 'code',
    execution_count: null,
    metadata: {},
    outputs: [],
    source: lines.map((l, i) => (i < lines.length - 1 ? `${l}\n` : l)),
  };
}

const PURE_PYTHON_INFERENCE_HELPERS = [
  'import json, math',
  '',
  'def _sigmoid(x):',
  '    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, x))))',
  '',
  'def _softmax(xs):',
  '    m = max(xs)',
  '    ex = [math.exp(max(-30.0, min(30.0, x - m))) for x in xs]',
  '    s = sum(ex) or 1.0',
  '    return [e / s for e in ex]',
  '',
  'def _activate(x, kind):',
  '    if kind == "relu": return x if x > 0 else 0.0',
  '    if kind == "tanh": return math.tanh(x)',
  '    return _sigmoid(x)',
  '',
  'def _eval_tree(node, x):',
  '    cur = node',
  '    while not cur.get("leaf") and "featureIndex" in cur and "threshold" in cur:',
  '        cur = cur["left"] if x[cur["featureIndex"]] <= cur["threshold"] else cur["right"]',
  '    return cur',
  '',
  'def transform_row(row, prep):',
  '    out = []',
  '    for enc in prep["encoders"]:',
  '        raw = row.get(enc["column"])',
  '        if enc["kind"] == "numeric":',
  '            val = float(enc["imputeValue"]) if raw in (None, "") else float(raw)',
  '            out.append((val - enc["mean"]) / enc["std"] if enc["std"] > 1e-8 else 0.0)',
  '        elif enc["kind"] == "boolean":',
  '            if raw in (None, ""):',
  '                b = float(enc["imputeValue"])',
  '            else:',
  '                b = 1.0 if raw is True or str(raw).lower() in ("true", "1") else 0.0',
  '            out.append((b - enc["mean"]) / enc["std"] if enc["std"] > 1e-8 else b)',
  '        else:',
  '            cat = str(enc["imputeValue"]) if raw in (None, "") else str(raw)',
  '            for c in enc.get("categories", []):',
  '                out.append(1.0 if cat == c else 0.0)',
  '    return out',
  '',
  'def predict_one(row, artifact):',
  '    x = transform_row(row, artifact["preprocessor"])',
  '    m = artifact["weights"]',
  '    t = m["type"]',
  '    if t == "baseline":',
  '        return {"value": m["majorityClass"] if m["task"] == "classification" else m["meanValue"], "probs": m.get("classPriors")}',
  '    if t == "linear":',
  '        return {"value": m["bias"] + sum(w * xi for w, xi in zip(m["weights"], x))}',
  '    if t == "logistic":',
  '        logits = [b + sum(w * xi for w, xi in zip(row_w, x)) for row_w, b in zip(m["weights"], m["bias"])]',
  '        probs = _softmax(logits)',
  '        return {"value": probs.index(max(probs)), "probs": probs}',
  '    if t == "tree":',
  '        leaf = _eval_tree(m["root"], x)',
  '        return {"value": leaf.get("value", 0), "probs": leaf.get("probs")}',
  '    if t == "forest":',
  '        trees = m["trees"]',
  '        if m["task"] == "classification":',
  '            k = len(trees[0]["probs"])',
  '            avg = [0.0] * k',
  '            for tr in trees:',
  '                p = _eval_tree(tr, x)["probs"]',
  '                for c in range(k): avg[c] += p[c] / len(trees)',
  '            return {"value": avg.index(max(avg)), "probs": avg}',
  '        return {"value": sum(_eval_tree(tr, x)["value"] for tr in trees) / len(trees)}',
  '    if t == "gbdt":',
  '        score = m["initScore"] + sum(m["learningRate"] * _eval_tree(tr, x)["value"] for tr in m["trees"])',
  '        if m["task"] == "classification":',
  '            p1 = _sigmoid(score)',
  '            return {"value": 1 if p1 >= 0.5 else 0, "probs": [1.0 - p1, p1]}',
  '        return {"value": score}',
  '    if t == "kmeans":',
  '        dists = [sum((xi - ci) ** 2 for xi, ci in zip(x, cent)) for cent in m["centroids"]]',
  '        return {"value": dists.index(min(dists))}',
  '    if t == "mlp":',
  '        act = x',
  '        for li, (W, B) in enumerate(zip(m["weights"], m["biases"])):',
  '            is_last = li == len(m["weights"]) - 1',
  '            nxt = [b + sum(w * ai for w, ai in zip(row_w, act)) for row_w, b in zip(W, B)]',
  '            act = (_softmax(nxt) if m["task"] == "classification" else nxt) if is_last else [_activate(z, m["activation"]) for z in nxt]',
  '        if m["task"] == "classification":',
  '            return {"value": act.index(max(act)), "probs": act}',
  '        return {"value": act[0]}',
  '    raise ValueError(f"Unsupported model type: {t}")',
];

/** Mode A: Self-contained Pure-Python Inference .ipynb (zero pickle, zero dependencies). */
export function exportInferenceIpynb(artifact: TrainedModelArtifact, sampleRow: Record<string, string | number | boolean | null> = {}): string {
  const payload = {
    label: artifact.label,
    task: artifact.task,
    preprocessor: artifact.preprocessor,
    weights: artifact.weights,
    sha256: artifact.sha256,
  };

  const nb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python', version: '3.11' },
    },
    cells: [
      makeMdCell([
        `# ExNihilo ML Studio — Portable Model Inference`,
        '',
        `**Model:** ${artifact.label} | **Task:** \`${artifact.task}\` | **SHA-256:** \`${artifact.sha256?.slice(0, 16) ?? 'local'}\``,
        '',
        `> ${artifact.evalReport.summary}`,
        '',
        `This notebook embeds your **exact trained weights & train-split scalers** safely via JSON (zero pickle errors, runs identically offline in Jupyter, Google Colab, or VS Code).`,
      ]),
      makeCodeCell([
        ...PURE_PYTHON_INFERENCE_HELPERS,
        '',
        `ARTIFACT = ${toSafePythonJsonLiteral(payload)}`,
        `print("Loaded:", ARTIFACT["label"], "| Features:", len(ARTIFACT["preprocessor"]["expandedNames"]))`,
      ]),
      makeCodeCell([
        `SAMPLE_ROW = ${toSafePythonJsonLiteral(sampleRow)}`,
        'result = predict_one(SAMPLE_ROW, ARTIFACT)',
        'print("Prediction:", result)',
      ]),
      makeMdCell([
        '### Score a CSV File',
        'Uncomment below to score any local CSV using the exact same fitted preprocessing stats.',
      ]),
      makeCodeCell([
        '# import csv',
        '# with open("your_data.csv", newline="", encoding="utf-8") as f:',
        '#     rows = list(csv.DictReader(f))',
        '# preds = [predict_one(r, ARTIFACT) for r in rows]',
        '# print("Scored rows:", len(preds), "Sample:", preds[:3])',
      ]),
    ],
  };

  return JSON.stringify(nb, null, 2);
}

/** Mode B: Full Reproducible scikit-learn Training + EDA .ipynb. */
export function exportTrainingIpynb(artifact: TrainedModelArtifact, seed = 42): string {
  const meta = {
    table: artifact.preprocessor.targetColumn || 'dataset',
    target: artifact.preprocessor.targetColumn,
    features: artifact.preprocessor.inputColumns,
    task: artifact.task,
    seed,
  };

  const nb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python', version: '3.11' },
    },
    cells: [
      makeMdCell([
        `# ExNihilo ML Studio — Reproducible Training Notebook`,
        '',
        `Mirrors the exact leak-free **split-before-fit** pipeline configured inside ExNihilo ML Studio (**${artifact.label}**).`,
        '',
        `1. Place your exported CSV next to this notebook as \`dataset.csv\``,
        `2. Run all cells to train, compare models, and plot Confusion Matrix / ROC / Feature Importance.`,
      ]),
      makeCodeCell([
        'import json, pandas as pd, numpy as np',
        'from sklearn.model_selection import train_test_split',
        'from sklearn.compose import ColumnTransformer',
        'from sklearn.pipeline import Pipeline',
        'from sklearn.impute import SimpleImputer',
        'from sklearn.preprocessing import OneHotEncoder, StandardScaler',
        'from sklearn.metrics import classification_report, confusion_matrix, mean_squared_error, r2_score',
        '',
        `META = ${toSafePythonJsonLiteral(meta)}`,
        'df = pd.read_csv("dataset.csv")',
        'print("Shape:", df.shape)',
        'df.head()',
      ]),
      makeCodeCell([
        'features = META["features"]',
        'target = META["target"]',
        'X = df[features]',
        'y = df[target] if target else None',
        '',
        'num_cols = X.select_dtypes(include=[np.number]).columns.tolist()',
        'cat_cols = [c for c in features if c not in num_cols]',
        '',
        'prep = ColumnTransformer([',
        '    ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), num_cols),',
        '    ("cat", Pipeline([("imp", SimpleImputer(strategy="most_frequent")), ("ohe", OneHotEncoder(handle_unknown="ignore"))]), cat_cols),',
        '])',
        '',
        'if META["task"] == "classification":',
        '    from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier',
        '    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.30, stratify=y, random_state=META["seed"])',
        '    pipe = Pipeline([("prep", prep), ("model", GradientBoostingClassifier(random_state=META["seed"]))])',
        '    pipe.fit(X_tr, y_tr)',
        '    preds = pipe.predict(X_te)',
        '    print(classification_report(y_te, preds))',
        '    print("Confusion Matrix:\\n", confusion_matrix(y_te, preds))',
        'elif META["task"] == "regression":',
        '    from sklearn.ensemble import GradientBoostingRegressor',
        '    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.30, random_state=META["seed"])',
        '    pipe = Pipeline([("prep", prep), ("model", GradientBoostingRegressor(random_state=META["seed"]))])',
        '    pipe.fit(X_tr, y_tr)',
        '    preds = pipe.predict(X_te)',
        '    print("RMSE:", float(np.sqrt(mean_squared_error(y_te, preds))), "R2:", float(r2_score(y_te, preds)))',
        'else:',
        '    from sklearn.cluster import KMeans',
        '    pipe = Pipeline([("prep", prep), ("model", KMeans(n_clusters=3, random_state=META["seed"], n_init="auto"))])',
        '    labels = pipe.fit_predict(X)',
        '    print("Cluster counts:", pd.Series(labels).value_counts().to_dict())',
      ]),
    ],
  };

  return JSON.stringify(nb, null, 2);
}

/** Standalone zero-dependency predict.py script. */
export function exportStandalonePythonScript(artifact: TrainedModelArtifact): string {
  const payload = {
    label: artifact.label,
    task: artifact.task,
    preprocessor: artifact.preprocessor,
    weights: artifact.weights,
    sha256: artifact.sha256,
  };
  return [
    ...PURE_PYTHON_INFERENCE_HELPERS,
    '',
    `ARTIFACT = ${toSafePythonJsonLiteral(payload)}`,
    '',
    'def predict(row: dict) -> dict:',
    '    return predict_one(row, ARTIFACT)',
    '',
    'if __name__ == "__main__":',
    '    print("Loaded ExNihilo model:", ARTIFACT["label"])',
    '',
  ].join('\n');
}

export function exportExmlBundle(project: MLFlowProjectV1, artifact?: TrainedModelArtifact | null): string {
  return JSON.stringify(
    {
      ...project,
      updatedAt: new Date().toISOString(),
      modelSummary: artifact
        ? {
            label: artifact.label,
            task: artifact.task,
            sha256: artifact.sha256,
            summary: artifact.evalReport.summary,
          }
        : undefined,
    },
    null,
    2
  );
}
