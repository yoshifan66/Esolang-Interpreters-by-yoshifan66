
const languageContainer = document.getElementById("language-container");
const languageSelect = document.getElementById("language-select");

const codeInput = document.getElementById("code");
const inputBox = document.getElementById("input");
const outputBox = document.getElementById("output");

const runButton = document.getElementById("run-button");
const status = document.getElementById("status");

let languages = [];
let currentLanguage = null;
let loading = false;

// Detect GitHub repository automatically
function getRepository() {
    const hostname = location.hostname;
    const path = location.pathname.split("/").filter(Boolean);

    if (!hostname.endsWith(".github.io")) {
        throw new Error("This website must be hosted on GitHub Pages.");
    }

    const owner = hostname.split(".")[0];

    const repository = path.length > 0
        ? path[0]
        : `${owner}.github.io`;

    return { owner, repository };
}

// Load all languages from the esolangs folder
async function loadLanguages() {
    if (loading) return;

    loading = true;
    status.textContent = "Loading languages...";

    languages = [];

    try {
        const { owner, repository } = getRepository();

        const apiURL = `https://api.github.com/repos/${owner}/${repository}/contents/esolangs`;

        const response = await fetch(apiURL);

        if (!response.ok) {
            throw new Error(
                `GitHub API error: ${response.status} ${response.statusText}`
            );
        }

        const files = await response.json();

        if (!Array.isArray(files)) {
            throw new Error("Invalid response from GitHub API.");
        }

        const jsFiles = files.filter(file =>
            file.type === "file" &&
            file.name.toLowerCase().endsWith(".js")
        );

        for (const file of jsFiles) {
            try {
                status.textContent = `Loading ${file.name}...`;

                if (!file.download_url) {
                    throw new Error("Missing download URL.");
                }

                const fileResponse = await fetch(file.download_url);

                if (!fileResponse.ok) {
                    throw new Error("Could not download file.");
                }

                const source = await fileResponse.text();

                const blob = new Blob(
                    [source],
                    { type: "text/javascript" }
                );

                const moduleURL = URL.createObjectURL(blob);

                let module;

                try {
                    module = await import(moduleURL);
                } finally {
                    URL.revokeObjectURL(moduleURL);
                }

                if (
                    !module.default ||
                    typeof module.default.run !== "function"
                ) {
                    throw new Error(
                        "The file must export a default object with a run() function."
                    );
                }

                languages.push({
                    name: module.default.name ||
                        file.name.replace(/\.js$/i, ""),
                    run: module.default.run,
                    filename: file.name
                });

            } catch (error) {
                console.error(
                    `Error loading ${file.name}:`,
                    error
                );
            }
        }

        updateLanguageList();

    } catch (error) {
        console.error(error);
        status.textContent = "Error: " + error.message;

    } finally {
        loading = false;
    }
}

// Update language selector
function updateLanguageList() {
    languageSelect.innerHTML = "";

    languageContainer.hidden = false;

    if (languages.length === 0) {
        currentLanguage = null;
        status.textContent = "No languages could be loaded.";
        codeInput.placeholder = "Write code here";
        return;
    }

    languages.forEach((language, index) => {
        const option = document.createElement("option");

        option.value = String(index);
        option.textContent = language.name;

        languageSelect.appendChild(option);
    });

    selectLanguage(0);

    status.textContent =
        `${languages.length} language(s) loaded.`;
}

// Select language
function selectLanguage(index) {
    currentLanguage = languages[index];

    if (!currentLanguage) return;

    languageSelect.value = String(index);

    codeInput.placeholder =
        `Write ${currentLanguage.name} code here`;
}

// Language selection event
languageSelect.addEventListener("change", () => {
    selectLanguage(Number(languageSelect.value));

    outputBox.value = "";
});

// Run selected interpreter
async function runCode() {
    if (!currentLanguage) {
        status.textContent = "No language selected.";
        return;
    }

    outputBox.value = "";
    status.textContent = "Running...";
    runButton.disabled = true;

    try {
        const result = await currentLanguage.run(
            codeInput.value,
            inputBox.value
        );

        if (result == null) {
            outputBox.value = "";
        } else if (typeof result === "object") {
            outputBox.value = result.output ?? "";

            if (result.errors?.length) {
                status.textContent = "Finished with errors.";
                console.error(result.errors);
            } else {
                status.textContent = "Finished.";
            }
        } else {
            outputBox.value = String(result);
            status.textContent = "Finished.";
        }

    } catch (error) {
        console.error(error);
        status.textContent = "Runtime error: " + error.message;
    } finally {
        runButton.disabled = false;
    }
}

// Run button event
runButton.addEventListener("click", runCode);

// Initial placeholders
codeInput.placeholder = "Write code here";
inputBox.placeholder = "Input something here";
outputBox.placeholder = "Output will be shown here";

// Start
loadLanguages();
