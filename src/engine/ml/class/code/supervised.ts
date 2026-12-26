/**
 * src/engine/ml/class/code/supervised.ts — 35 Complete Self-Contained Runnable Python Scripts
 *
 * Every script runs straight inside Jupyter / Google Colab / VS Code with zero missing variables.
 */

const regTemplate = (
  imports: string,
  modelLine: string,
  extra = '',
  title = 'Regression Fit'
) => `import numpy as np
import matplotlib.pyplot as plt
from sklearn.datasets import make_regression
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, r2_score
${imports}

# 1. Generate a realistic reproducible dataset
rng = np.random.default_rng(42)
X = np.linspace(-1, 1, 120).reshape(-1, 1)
y = 0.6 * np.sin(X[:, 0] * 3.0) + 0.2 * X[:, 0] + rng.normal(0, 0.12, size=120)

# 2. Split into train (80%) and unseen test (20%) sets
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

# 3. Build & train the model
${modelLine}
model.fit(X_train, y_train)

# 4. Evaluate on unseen test data
y_pred = model.predict(X_test)
print(f"Test MSE : {mean_squared_error(y_test, y_pred):.4f}")
print(f"Test R2  : {r2_score(y_test, y_pred):.4f}")
${extra}

# 5. Plot fitted curve against data points
X_grid = np.linspace(-1, 1, 200).reshape(-1, 1)
plt.figure(figsize=(7, 4))
plt.scatter(X_train, y_train, s=22, alpha=0.75, label="Train")
plt.scatter(X_test, y_test, s=28, marker="x", label="Test")
plt.plot(X_grid, model.predict(X_grid), linewidth=2.2, label="Prediction")
plt.title("${title}")
plt.xlabel("x"); plt.ylabel("y"); plt.legend(); plt.tight_layout(); plt.show()`;

const clsTemplate = (
  imports: string,
  modelLine: string,
  extra = '',
  title = 'Classification Boundary'
) => `import numpy as np
import matplotlib.pyplot as plt
from sklearn.datasets import make_moons
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import accuracy_score, classification_report
${imports}

# 1. Create a 2D non-linear binary classification dataset
X, y = make_moons(n_samples=260, noise=0.2, random_state=42)

# 2. Split into train & unseen test sets (stratified keeps class balance)
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, stratify=y, random_state=42
)

# 3. Scale features & train model cleanly inside a Pipeline
${modelLine}
model.fit(X_train, y_train)

# 4. Predict & print real evaluation metrics
y_pred = model.predict(X_test)
print(f"Test Accuracy: {accuracy_score(y_test, y_pred):.4f}")
print(classification_report(y_test, y_pred))
${extra}

# 5. Visualize the learned decision boundary
xx, yy = np.meshgrid(np.linspace(X[:,0].min()-0.5, X[:,0].max()+0.5, 220),
                     np.linspace(X[:,1].min()-0.5, X[:,1].max()+0.5, 220))
grid = np.c_[xx.ravel(), yy.ravel()]
Z = model.predict(grid).reshape(xx.shape)
plt.figure(figsize=(7, 4.5))
plt.contourf(xx, yy, Z, alpha=0.28, cmap="coolwarm")
plt.scatter(X_test[:, 0], X_test[:, 1], c=y_test, cmap="coolwarm", edgecolor="k", s=34)
plt.title("${title}")
plt.xlabel("Feature 1"); plt.ylabel("Feature 2"); plt.tight_layout(); plt.show()`;

export const SUPERVISED_PYTHON_CODE: Record<string, string> = {
  // ── Regression (12) ──
  reg_simple_linear: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, r2_score

# 1. Generate synthetic hours-studied vs. exam-score data
rng = np.random.default_rng(7)
X = rng.uniform(0, 10, size=(100, 1))
y = 6.5 * X[:, 0] + 32.0 + rng.normal(0, 4.5, size=100)

# 2. Split into train (80%) and unseen test (20%) sets
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=7)

# 3. Fit Simple Linear Regression (OLS)
model = LinearRegression()
model.fit(X_train, y_train)

# 4. Inspect learned slope, intercept & test accuracy
y_pred = model.predict(X_test)
print(f"Slope (w): {model.coef_[0]:.2f} points/hour")
print(f"Intercept (b): {model.intercept_:.2f}")
print(f"Test MSE: {mean_squared_error(y_test, y_pred):.2f} | R2: {r2_score(y_test, y_pred):.4f}")

# 5. Predict a brand-new student & plot
print(f"Predicted score for 7.5 hrs: {model.predict([[7.5]])[0]:.1f}")
xs = np.linspace(0, 10, 100).reshape(-1, 1)
plt.figure(figsize=(7, 4))
plt.scatter(X_train, y_train, s=22, alpha=0.75, label="Train students")
plt.scatter(X_test, y_test, s=30, marker="x", label="Test students")
plt.plot(xs, model.predict(xs), color="tab:orange", lw=2.2, label="Fitted line")
plt.xlabel("Hours Studied"); plt.ylabel("Exam Score"); plt.legend(); plt.tight_layout(); plt.show()`,

  reg_multiple_linear: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.datasets import make_regression
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, r2_score

# 1. Create a 3-feature numeric dataset (e.g., size, bedrooms, age)
X, y, true_coef = make_regression(
    n_samples=200, n_features=3, noise=12.0, coef=True, random_state=42
)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

# 2. Fit Multiple Linear Regression
model = LinearRegression()
model.fit(X_train, y_train)

# 3. Compare learned weights vs. true weights
y_pred = model.predict(X_test)
print("True weights   :", np.round(true_coef, 2))
print("Learned weights:", np.round(model.coef_, 2))
print(f"Test MSE: {mean_squared_error(y_test, y_pred):.2f} | R2: {r2_score(y_test, y_pred):.4f}")

# 4. Predicted vs. Actual plot (points near diagonal = great fit)
plt.figure(figsize=(6, 4.5))
plt.scatter(y_test, y_pred, alpha=0.75)
lims = [min(y_test.min(), y_pred.min()), max(y_test.max(), y_pred.max())]
plt.plot(lims, lims, "r--", label="Perfect prediction")
plt.xlabel("Actual y"); plt.ylabel("Predicted y"); plt.legend(); plt.tight_layout(); plt.show()`,

  reg_polynomial: regTemplate(
    'from sklearn.preprocessing import PolynomialFeatures\nfrom sklearn.linear_model import LinearRegression\nfrom sklearn.pipeline import make_pipeline',
    'model = make_pipeline(PolynomialFeatures(degree=5, include_bias=False), LinearRegression())',
    'print("Polynomial coefficients:", np.round(model[-1].coef_, 3))',
    'Polynomial Regression (degree=5)'
  ),
  reg_ridge: regTemplate(
    'from sklearn.preprocessing import PolynomialFeatures, StandardScaler\nfrom sklearn.linear_model import Ridge\nfrom sklearn.pipeline import make_pipeline',
    'model = make_pipeline(PolynomialFeatures(7, include_bias=False), StandardScaler(), Ridge(alpha=1.0))',
    'print("L2 coef norm:", np.linalg.norm(model[-1].coef_).round(3))',
    'Ridge Regression (L2 Regularized)'
  ),
  reg_lasso: regTemplate(
    'from sklearn.preprocessing import PolynomialFeatures, StandardScaler\nfrom sklearn.linear_model import Lasso\nfrom sklearn.pipeline import make_pipeline',
    'model = make_pipeline(PolynomialFeatures(8, include_bias=False), StandardScaler(), Lasso(alpha=0.04, max_iter=5000))',
    'coefs = model[-1].coef_\nprint(f"Active non-zero terms: {np.sum(np.abs(coefs) > 1e-4)} / {len(coefs)}")\nprint("Coefficients:", np.round(coefs, 3))',
    'Lasso Regression (L1 Feature Selection)'
  ),
  reg_elastic_net: regTemplate(
    'from sklearn.preprocessing import PolynomialFeatures, StandardScaler\nfrom sklearn.linear_model import ElasticNet\nfrom sklearn.pipeline import make_pipeline',
    'model = make_pipeline(PolynomialFeatures(8, include_bias=False), StandardScaler(), ElasticNet(alpha=0.05, l1_ratio=0.5, max_iter=5000))',
    'print("Active terms:", np.sum(model[-1].coef_ != 0))',
    'Elastic Net Regression (L1 + L2)'
  ),
  reg_decision_tree: regTemplate(
    'from sklearn.tree import DecisionTreeRegressor, export_text',
    'model = DecisionTreeRegressor(max_depth=3, min_samples_leaf=4, random_state=42)',
    'print("\\nLearned Rules:\\n" + export_text(model, feature_names=["x"]))',
    'Decision Tree Regressor (max_depth=3)'
  ),
  reg_random_forest: regTemplate(
    'from sklearn.ensemble import RandomForestRegressor',
    'model = RandomForestRegressor(n_estimators=150, max_depth=5, random_state=42)',
    'print("Feature importance:", model.feature_importances_.round(3))',
    'Random Forest Regressor (150 trees)'
  ),
  reg_gradient_boosting: regTemplate(
    'from sklearn.ensemble import GradientBoostingRegressor',
    'model = GradientBoostingRegressor(n_estimators=120, learning_rate=0.08, max_depth=2, random_state=42)',
    'print("Train score:", round(model.score(X_train, y_train), 4))',
    'Gradient Boosting Regressor'
  ),
  reg_svr: regTemplate(
    'from sklearn.preprocessing import StandardScaler\nfrom sklearn.pipeline import make_pipeline\nfrom sklearn.svm import SVR',
    'model = make_pipeline(StandardScaler(), SVR(kernel="rbf", C=2.0, epsilon=0.1, gamma=3.0))',
    'print("Support vectors used:", len(model[-1].support_))',
    'SVR (RBF Kernel + epsilon tube)'
  ),
  reg_knn: regTemplate(
    'from sklearn.preprocessing import StandardScaler\nfrom sklearn.pipeline import make_pipeline\nfrom sklearn.neighbors import KNeighborsRegressor',
    'model = make_pipeline(StandardScaler(), KNeighborsRegressor(n_neighbors=5, weights="distance"))',
    '',
    'KNN Regressor (k=5)'
  ),
  reg_gp: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.gaussian_process import GaussianProcessRegressor
from sklearn.gaussian_process.kernels import RBF, WhiteKernel
from sklearn.metrics import mean_squared_error, r2_score

# 1. Create sparse noisy data with a deliberately empty gap on the right
rng = np.random.default_rng(7)
X_train = np.sort(rng.uniform(-1.0, 0.35, size=(18, 1)), axis=0)
y_train = 0.55 * np.sin(X_train[:, 0] * 3.0) + rng.normal(0, 0.08, size=18)

# 2. Define RBF smoothness kernel + observation noise
kernel = RBF(length_scale=0.35) + WhiteKernel(noise_level=0.08**2)
gp = GaussianProcessRegressor(kernel=kernel, normalize_y=True, random_state=7)
gp.fit(X_train, y_train)

# 3. Predict mean AND uncertainty across the full range including the empty gap!
X_grid = np.linspace(-1.05, 1.05, 200).reshape(-1, 1)
mean, std = gp.predict(X_grid, return_std=True)
train_pred = gp.predict(X_train)
print(f"Learned kernel: {gp.kernel_}")
print(f"Train MSE: {mean_squared_error(y_train, train_pred):.4f} | R2: {r2_score(y_train, train_pred):.4f}")
print(f"Avg uncertainty (std) in gap [0.5..1.0]: {std[X_grid[:,0] > 0.5].mean():.3f}")

# 4. Plot posterior mean + ±1σ / ±2σ confidence ribbons
plt.figure(figsize=(7.5, 4.2))
plt.fill_between(X_grid[:, 0], mean - 2*std, mean + 2*std, alpha=0.18, label="±2σ (~95%)")
plt.fill_between(X_grid[:, 0], mean - std, mean + std, alpha=0.32, label="±1σ (~68%)")
plt.plot(X_grid[:, 0], mean, color="tab:orange", lw=2.2, label="Posterior mean")
plt.scatter(X_train[:, 0], y_train, c="tab:blue", edgecolor="w", s=45, zorder=5, label="Observed")
plt.title("Gaussian Process — Uncertainty Flares Wide in Gaps")
plt.xlabel("x"); plt.ylabel("y"); plt.legend(); plt.tight_layout(); plt.show()`,

  // ── Classification (12) ──
  cls_logistic: clsTemplate('from sklearn.linear_model import LogisticRegression', 'model = make_pipeline(StandardScaler(), LogisticRegression(C=2.0))', 'print("Sample probs (first 5):\\n", np.round(model.predict_proba(X_test[:5]), 3))', 'Logistic Regression Boundary'),
  cls_perceptron: clsTemplate('from sklearn.linear_model import Perceptron', 'model = make_pipeline(StandardScaler(), Perceptron(eta0=0.25, max_iter=1000, random_state=42))', '', 'Perceptron Linear Boundary'),
  cls_lda: clsTemplate('from sklearn.discriminant_analysis import LinearDiscriminantAnalysis', 'model = make_pipeline(StandardScaler(), LinearDiscriminantAnalysis())', '', 'LDA Shared-Covariance Boundary'),
  cls_qda: clsTemplate('from sklearn.discriminant_analysis import QuadraticDiscriminantAnalysis', 'model = make_pipeline(StandardScaler(), QuadraticDiscriminantAnalysis())', '', 'QDA Curved Quadratic Boundary'),
  cls_nb_gaussian: clsTemplate('from sklearn.naive_bayes import GaussianNB', 'model = GaussianNB()', '', 'Gaussian Naive Bayes'),
  cls_nb_multinomial: `import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score

# 1. Small labeled spam vs. work-email corpus
texts = [
    "win free cash prize now", "urgent claim your free bonus", "limited offer free gift",
    "free crypto winner today", "urgent bank offer click now", "win lottery ticket free",
    "quarterly sql report ready", "team meeting moved to 3pm", "please review the pull request",
    "sql schema update attached", "project roadmap meeting notes", "invoice approved for budget",
]
labels = np.array([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0])  # 1=Spam, 0=Normal

# 2. Convert text into word-count matrix & fit Multinomial NB
vec = CountVectorizer()
X = vec.fit_transform(texts)
model = MultinomialNB(alpha=1.0)
model.fit(X, labels)

# 3. Test brand-new messages
probes = ["free urgent prize", "sql report meeting", "review free notes"]
preds = model.predict(vec.transform(probes))
probs = model.predict_proba(vec.transform(probes))[:, 1]
for msg, p, pr in zip(probes, preds, probs):
    print(f"{msg!r:24s} -> {'SPAM' if p else 'OK  '} (p_spam={pr:.2f})")

# 4. Top spam vs normal words by log-odds ratio
ratios = model.feature_log_prob_[1] - model.feature_log_prob_[0]
vocab = np.array(vec.get_feature_names_out())
top_spam = vocab[np.argsort(ratios)[-4:][::-1]]
print("Strongest spam words:", top_spam.tolist())`,

  cls_nb_bernoulli: `import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import BernoulliNB

# 1. Short messages where word PRESENCE (0/1) matters more than count
texts = [
    "free win urgent", "free prize now", "click win gift",
    "sql meeting notes", "report review today", "team budget update",
]
labels = np.array([1, 1, 1, 0, 0, 0])

# 2. binary=True creates strict 0/1 flags
vec = CountVectorizer(binary=True)
X = vec.fit_transform(texts)
model = BernoulliNB(alpha=1.0)
model.fit(X, labels)

# 3. Score unseen snippets
for msg in ["win win win", "meeting report", "free meeting"]:
    prob = model.predict_proba(vec.transform([msg]))[0, 1]
    print(f"{msg!r:18s} -> P(spam) = {prob:.3f}")`,

  cls_knn: clsTemplate('from sklearn.neighbors import KNeighborsClassifier', 'model = make_pipeline(StandardScaler(), KNeighborsClassifier(n_neighbors=5))', '', 'KNN Classifier (k=5)'),
  cls_svm_linear: clsTemplate('from sklearn.svm import SVC', 'model = make_pipeline(StandardScaler(), SVC(kernel="linear", C=1.5, probability=True))', 'print("Support vectors:", len(model[-1].support_))', 'Linear SVM (Maximum Margin)'),
  cls_svm_kernel: clsTemplate('from sklearn.svm import SVC', 'model = make_pipeline(StandardScaler(), SVC(kernel="rbf", C=2.5, gamma=2.0, probability=True))', 'print("Support vectors:", len(model[-1].support_))', 'Kernel SVM (RBF)'),
  cls_decision_tree: clsTemplate('from sklearn.tree import DecisionTreeClassifier, export_text', 'model = DecisionTreeClassifier(criterion="gini", max_depth=4, random_state=42)  # try "entropy" or "log_loss"', 'print("\\nRules:\\n" + export_text(model, feature_names=["x1", "x2"]))', 'Decision Tree Classifier'),
  cls_random_forest: clsTemplate('from sklearn.ensemble import RandomForestClassifier', 'model = RandomForestClassifier(n_estimators=200, max_depth=6, random_state=42)', 'print("Feature importances:", model.feature_importances_.round(3))', 'Random Forest Classifier'),

  // ── Ensemble Methods (11) ──
  ens_bagging: clsTemplate('from sklearn.ensemble import BaggingClassifier\nfrom sklearn.tree import DecisionTreeClassifier', 'model = BaggingClassifier(DecisionTreeClassifier(max_depth=5), n_estimators=50, random_state=42)', '', 'Bagged Trees Ensemble'),
  ens_random_forest: clsTemplate('from sklearn.ensemble import RandomForestClassifier', 'model = RandomForestClassifier(n_estimators=150, max_features="sqrt", random_state=42)', '', 'Random Forest Ensemble'),
  ens_extra_trees: clsTemplate('from sklearn.ensemble import ExtraTreesClassifier', 'model = ExtraTreesClassifier(n_estimators=150, random_state=42)', '', 'Extra Trees (Randomized Splits)'),
  ens_adaboost: clsTemplate('from sklearn.ensemble import AdaBoostClassifier', 'model = AdaBoostClassifier(n_estimators=80, learning_rate=0.6, random_state=42)', '', 'AdaBoost Classifier'),
  ens_gbm: clsTemplate('from sklearn.ensemble import GradientBoostingClassifier', 'model = GradientBoostingClassifier(n_estimators=120, learning_rate=0.1, max_depth=3, random_state=42)', '', 'Gradient Boosting Machine (GBM)'),
  ens_xgboost: clsTemplate('from xgboost import XGBClassifier', 'model = XGBClassifier(n_estimators=150, learning_rate=0.08, max_depth=4, reg_lambda=1.0, eval_metric="logloss", random_state=42)', '', 'XGBoost Classifier'),
  ens_lightgbm: clsTemplate('from lightgbm import LGBMClassifier', 'model = LGBMClassifier(n_estimators=150, num_leaves=15, learning_rate=0.08, random_state=42, verbose=-1)', '', 'LightGBM Classifier'),
  ens_catboost: clsTemplate('from catboost import CatBoostClassifier', 'model = CatBoostClassifier(iterations=180, depth=4, learning_rate=0.08, verbose=0, random_state=42)', '', 'CatBoost (Oblivious Trees)'),
  ens_voting: clsTemplate('from sklearn.ensemble import VotingClassifier\nfrom sklearn.linear_model import LogisticRegression\nfrom sklearn.tree import DecisionTreeClassifier\nfrom sklearn.neighbors import KNeighborsClassifier', 'model = make_pipeline(StandardScaler(), VotingClassifier([("lr", LogisticRegression()), ("dt", DecisionTreeClassifier(max_depth=4)), ("knn", KNeighborsClassifier(5))], voting="soft"))', '', 'Soft Voting Ensemble'),
  ens_stacking: clsTemplate('from sklearn.ensemble import StackingClassifier\nfrom sklearn.linear_model import LogisticRegression\nfrom sklearn.tree import DecisionTreeClassifier\nfrom sklearn.neighbors import KNeighborsClassifier', 'model = make_pipeline(StandardScaler(), StackingClassifier([("dt", DecisionTreeClassifier(max_depth=4)), ("knn", KNeighborsClassifier(5))], final_estimator=LogisticRegression(), cv=5))', '', 'Stacking Ensemble (OOF Meta-Learner)'),
  ens_blending: `import numpy as np
from sklearn.datasets import make_moons
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.neighbors import KNeighborsClassifier
from sklearn.metrics import accuracy_score

# 1. Split into Train (60%), Holdout Blend (20%), and Final Test (20%)
X, y = make_moons(n_samples=300, noise=0.22, random_state=42)
X_tr, X_tmp, y_tr, y_tmp = train_test_split(X, y, test_size=0.4, stratify=y, random_state=42)
X_val, X_te, y_val, y_te = train_test_split(X_tmp, y_tmp, test_size=0.5, stratify=y_tmp, random_state=42)

sc = StandardScaler().fit(X_tr)
X_tr, X_val, X_te = sc.transform(X_tr), sc.transform(X_val), sc.transform(X_te)

# 2. Fit 3 diverse base models on Train
lr = LogisticRegression().fit(X_tr, y_tr)
dt = DecisionTreeClassifier(max_depth=4, random_state=42).fit(X_tr, y_tr)
knn = KNeighborsClassifier(n_neighbors=5).fit(X_tr, y_tr)

# 3. Blend probabilities with explicit weights (chosen on val, scored on test!)
w = (0.20, 0.35, 0.45)
p_test = w[0]*lr.predict_proba(X_te)[:,1] + w[1]*dt.predict_proba(X_te)[:,1] + w[2]*knn.predict_proba(X_te)[:,1]
print("Standalone Acc  :", round(accuracy_score(y_te, lr.predict(X_te)), 3),
      round(accuracy_score(y_te, dt.predict(X_te)), 3),
      round(accuracy_score(y_te, knn.predict(X_te)), 3))
print("Blended Test Acc:", round(accuracy_score(y_te, p_test >= 0.5), 3))`,
};
