import { Plugin, setIcon, Menu } from 'obsidian';

export default class MyPlugin extends Plugin {
	// This is where you would store your plugin's settings.
	// For now, it's not being used.
	settings: any;

	async onload() {
		await this.loadSettings();
		this.registerMarkdownCodeBlockProcessor("advanced-data", async (source, el, ctx) => {
			el.empty(); // Clear the element

			try {
				// 1. Parse the configuration from the code block
				const tableConfig = JSON.parse(source);

				// Determine if the table is editable. Default to true.
				// Handles boolean false and string "false" (case-insensitive).
				const isEditable = tableConfig.editable === undefined || (tableConfig.editable !== false && String(tableConfig.editable).toLowerCase() !== 'false');

				// 2. Validate the configuration
				if (typeof tableConfig !== "object" || tableConfig === null || !tableConfig.name || !Array.isArray(tableConfig.columns)) {
					el.createEl("div", { text: 'Error: A "name" and "columns" array are required in the JSON configuration.' });
					return;
				}

				// 3. Prepare file paths
				const notePathParts = ctx.sourcePath.split('/');
				const noteFileName = notePathParts.pop() || '';
				const noteName = noteFileName.replace(/\.md$/, '');
				const noteDir = notePathParts.join('/');

				if (!noteName) {
					el.createEl("div", { text: "Error: Could not determine the note name." });
					return;
				}

				const dataDir = (noteDir ? `${noteDir}/` : '') + '!advanced-data';
				const noteDataDir = `${dataDir}/${noteName}`;
				const dataFilePath = `${noteDataDir}/${tableConfig.name}.json`;

				// 4. Ensure the data directory exists
				if (!(await this.app.vault.adapter.exists(dataDir))) {
					await this.app.vault.createFolder(dataDir);
				}
				if (!(await this.app.vault.adapter.exists(noteDataDir))) {
					await this.app.vault.createFolder(noteDataDir);
				}

				// 5. Read existing data for the current table, or initialize.
				let tableStore: { config: any; data: any[]; groupBy?: string | null } = { config: tableConfig, data: [] };
				if (await this.app.vault.adapter.exists(dataFilePath)) {
					const fileContent = await this.app.vault.adapter.read(dataFilePath);
					if (fileContent) {
						tableStore = JSON.parse(fileContent);
					}
				}

				// 6. Update config and ensure data array exists
				tableStore.config = tableConfig;
				if (!tableStore.data) {
					tableStore.data = [];
				}
				// Save the initial/updated structure to the file immediately
				await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));
				const tableData = tableStore.data;

				// Pre-assign colors for any "Rainbow" themed columns
				const rainbowColors = ['#FFADAD', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF', '#A0C4FF', '#BDB2FF', '#FFC6FF'];
				const optionColorMap: Map<string, string> = new Map();
				tableConfig.columns.forEach((col: any) => {
					let optionsArray: string[] | undefined;
					if (Array.isArray(col.options)) {
						optionsArray = col.options;
					} else if (typeof col.options === 'object' && col.options !== null && Array.isArray(col.options.values)) {

						optionsArray = col.options.values;
					}

					if (col.theme === 'Rainbow' && optionsArray) {
						let colorIndex = 0; // Reset color cycle for each column
						optionsArray.forEach((option: string) => {
							if (!optionColorMap.has(option)) {
								optionColorMap.set(option, rainbowColors[colorIndex % rainbowColors.length]);
							}
							colorIndex++; // Always increment to handle shared option names correctly
						});
					}
				});

				// 7. Render the table
				el.createEl("h4", { text: tableConfig.name });

				const renderCellContent = (cell: HTMLTableCellElement, col: any, cellValue: string, rowIndex: number) => {
					// If the column is an 'option' type, render a dropdown (or multi-select) for editing
					if (col.type === 'option' && col.options) {
						let optionsArray: string[] = [];
						let isMultiple = false;
						if (Array.isArray(col.options)) {
							optionsArray = col.options;
						} else if (typeof col.options === 'object' && col.options !== null && Array.isArray(col.options.values)) {
							optionsArray = col.options.values;
							isMultiple = col.options.multiple === true || String(col.options.multiple).toLowerCase() === 'true';
						}

						if (isMultiple) {
							// Ensure cellValue is an array for multi-select
							const currentValues: string[] = Array.isArray(cellValue) ? cellValue : [];

							// Create a container div that will hold the tags
							const tagContainer = cell.createDiv({ cls: 'adv-data-multi-option-cell' });
							// Add inline styles for static export
							tagContainer.style.display = 'flex';
							tagContainer.style.flexWrap = 'wrap';
							tagContainer.style.alignItems = 'center';
							tagContainer.style.gap = '4px';
							tagContainer.style.minHeight = '100%';

							const renderTags = () => {
								tagContainer.empty(); // Clear the container to re-render

								// Render existing tags
								currentValues.forEach(value => {
									const tagEl = tagContainer.createDiv({ cls: 'adv-data-tag' });
									tagEl.setText(value);
									// Add inline styles for static export
									tagEl.style.display = 'flex';
									tagEl.style.alignItems = 'center';
									tagEl.style.backgroundColor = 'var(--background-secondary)';
									tagEl.style.padding = '2px 8px';
									tagEl.style.borderRadius = '12px';
									tagEl.style.fontSize = '0.9em';
									tagEl.style.whiteSpace = 'nowrap';

									if (isEditable) {
										const removeBtn = tagEl.createSpan({ cls: 'adv-data-tag-remove' });
										// Add inline styles for static export
										removeBtn.style.marginLeft = '6px';
										removeBtn.style.cursor = 'pointer';
										removeBtn.style.display = 'flex';
										removeBtn.style.alignItems = 'center';
										removeBtn.style.justifyContent = 'center';
										removeBtn.style.width = '16px';
										removeBtn.style.height = '16px';
										removeBtn.style.borderRadius = '50%';
										setIcon(removeBtn, 'x');
										removeBtn.onclick = async (e) => {
											e.stopPropagation(); // Prevent any other click events
											const index = currentValues.indexOf(value);
											if (index > -1) {
												currentValues.splice(index, 1);
											}
											tableStore.data[rowIndex][col.id] = currentValues;
											await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));
											renderTags(); // Re-render the cell content
										};
									}
								});

								// Render "Add" button if editable
								if (isEditable) {
									const addButton = tagContainer.createDiv({ cls: 'adv-data-tag-add' });
									// Add inline styles for static export
									addButton.style.cursor = 'pointer';
									addButton.style.display = 'flex';
									addButton.style.alignItems = 'center';
									addButton.style.justifyContent = 'center';
									addButton.style.width = '22px';
									addButton.style.height = '22px';
									addButton.style.borderRadius = '50%';
									addButton.style.backgroundColor = 'var(--background-secondary)';
									setIcon(addButton, 'plus');
									addButton.onclick = (e) => {
										e.stopPropagation();
										const menu = new Menu();
										const availableOptions = optionsArray.filter(opt => !currentValues.includes(opt));

										if (availableOptions.length === 0) {
											menu.addItem((item) =>
												item.setTitle("No more options to add").setDisabled(true)
											);
										} else {
											availableOptions.forEach(opt => {
												menu.addItem((item) =>
													item.setTitle(opt).onClick(async () => {
														currentValues.push(opt);
														tableStore.data[rowIndex][col.id] = currentValues;
														await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));
														renderTags(); // Re-render
													})
												);
											});
										}
										menu.showAtMouseEvent(e);
									};
								}

								// For static export, store the value in a data attribute
								tagContainer.setAttribute('data-values', currentValues.join(', '));
							};

							renderTags();
							return; // Exit early, as we've handled the multi-select case
						}


						// --- Single-select option logic (unchanged) ---

						if (!isEditable) {
							cell.setText(cellValue);
						} else {
							// Create a wrapper for custom styling, as we can't easily style the select element itself.
							const selectWrapper = cell.createDiv({ cls: 'adv-data-select-wrapper' });
							const select = selectWrapper.createEl('select');
							// isMultiple is always false here due to early return above, but keeping for consistency if logic changes
							if (isMultiple) {
								select.setAttribute('multiple', 'true');
							}

							// Add the 'selected' attribute to the correct option for static export
							optionsArray.forEach((opt: string) => {
								const optionEl = select.createEl('option', { text: opt, value: opt });
								if (opt === cellValue) { // Use setAttribute for static HTML export
									optionEl.setAttribute('selected', 'true');
								}
							});

							// Apply Rainbow theme styling if applicable
							if (col.theme === 'Rainbow') {
								select.addClass('rainbow-theme');
								select.style.backgroundColor = optionColorMap.get(cellValue) || '';
								select.style.borderRadius = '8px';
								select.style.border = 'none';
								select.style.fontWeight = '600';
								select.style.color = '#111';
							}

							select.onchange = async () => {
								let newValue: string | string[];
								if (isMultiple) {
									newValue = Array.from(select.selectedOptions).map(opt => opt.value);
								} else {
									newValue = select.value;
								}

								// Update the in-memory data. For multi-select, this will be an array.
								tableStore.data[rowIndex][col.id] = newValue;

								// Update styling if it's a rainbow theme
								if (col.theme === 'Rainbow' && typeof newValue === 'string') {
									select.style.backgroundColor = optionColorMap.get(newValue) || '';
								}

								// Save the change to the file
								await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));
							};
						}
					} else if (col.type === 'string') {
						if (!isEditable) {
							cell.setText(cellValue);
						} else {
							const input = cell.createEl('input', { type: 'text' });
							input.value = cellValue;
							input.setAttribute('value', cellValue); // For static export

							input.onblur = async () => {
								const newValue = input.value;
								if (newValue !== tableStore.data[rowIndex][col.id]) {
									tableStore.data[rowIndex][col.id] = newValue;
									await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));
									// Update attribute for future exports without full reload
									input.setAttribute('value', newValue);
								}
							};
						}
					} else {
						// For multi-select, cellValue might be an array. Display it as a comma-separated string.
						if (Array.isArray(cellValue)) {
							cell.setText(cellValue.join(', '));
						} else {
							cell.setText(cellValue);
						}
					}
				};

				// Create a container for the table area that we can clear and re-render
				const tableContainer = el.createDiv();
				tableContainer.addClass('adv-data-table-container');

				const renderTableArea = (groupByColumnId: string | null) => {
					tableContainer.empty();

					if (!groupByColumnId) {
						// Render a single, ungrouped table
						const table = tableContainer.createEl("table");
						const thead = table.createEl("thead");
						const headerRow = thead.createEl("tr");
						tableConfig.columns.forEach((col: any) => {
							const th = headerRow.createEl("th", { cls: "adv-data-th" });
							const headerContent = th.createDiv({ cls: "adv-data-th-content" });

							if (col.icon) {
								setIcon(headerContent, col.icon);
								// The icon element will be the first child
								const iconEl = headerContent.children[0];
								if (iconEl) iconEl.addClass('adv-data-icon');
							}
							headerContent.createSpan({ text: col.name });
						});
						if (isEditable) {
							headerRow.createEl("th"); // Empty header for delete button column
						}

						const tbody = table.createEl("tbody");
						tableData.forEach((rowData, rowIndex) => {
							const row = tbody.createEl("tr");
							tableConfig.columns.forEach((col: any) => {
								const cell = row.createEl("td");
								let cellValue = rowData[col.id];
								if (cellValue === undefined || cellValue === null) {
									cellValue = "";
								}

								renderCellContent(cell, col, cellValue, rowIndex);
							});
							if (isEditable) {
								// Add delete button
								const actionCell = row.createEl("td");
								const deleteButton = actionCell.createEl("button");
								setIcon(deleteButton, "trash-2"); deleteButton.onclick = () => {
									// Find the actual index in the master data array before splicing
									const masterIndex = tableStore.data.indexOf(rowData);
									if (masterIndex > -1) {
										tableStore.data.splice(masterIndex, 1);
										this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2)).then(() => row.remove());
									}
								};
							}
						});
					} else {
						// Render grouped tables
						const groupValues = [...new Set(tableData.map(row => row[groupByColumnId]))].sort();
						const columnsInGroupedTable = tableConfig.columns.filter((c: any) => c.id !== groupByColumnId);

						groupValues.forEach(groupValue => {
							tableContainer.createEl('h5', { text: groupValue });
							const table = tableContainer.createEl("table");
							const thead = table.createEl("thead");
							const headerRow = thead.createEl("tr");
							columnsInGroupedTable.forEach((col: any) => {
								const th = headerRow.createEl("th", { cls: "adv-data-th" });
								const headerContent = th.createDiv({ cls: "adv-data-th-content" });

								if (col.icon) {
									setIcon(headerContent, col.icon);
									const iconEl = headerContent.children[0];
									if (iconEl) iconEl.addClass('adv-data-icon');
								}
								headerContent.createSpan({ text: col.name });
							});
							if (isEditable) {
								headerRow.createEl("th"); // Empty header for delete button column
							}

							const tbody = table.createEl("tbody");
							const filteredData = tableData.map((row, index) => ({ row, index })).filter(({ row }) => row[groupByColumnId] === groupValue);

							filteredData.forEach(({ row: rowData, index: originalRowIndex }) => {
								const row = tbody.createEl("tr");
								columnsInGroupedTable.forEach((col: any) => {
									const cell = row.createEl("td");
									let cellValue = rowData[col.id];
									if (cellValue === undefined || cellValue === null) {
										cellValue = "";
									}
									renderCellContent(cell, col, cellValue, originalRowIndex);
								});
								if (isEditable) {
									// Add delete button
									const actionCell = row.createEl("td");
									const deleteButton = actionCell.createEl("button");
									setIcon(deleteButton, "trash-2"); deleteButton.onclick = () => {
										// Find the actual index in the master data array before splicing
										// Use originalRowIndex which correctly maps to the tableStore.data array
										if (originalRowIndex > -1 && originalRowIndex < tableStore.data.length) {
											tableStore.data.splice(originalRowIndex, 1);
											this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2)).then(() => row.remove());
										}
									};
								}
							});
						});
					}
				};

				// Create the "Group by" dropdown
				const groupByContainer = el.createDiv();
				groupByContainer.style.marginBottom = '10px';
				groupByContainer.createEl('label', { text: 'Group by: ' });
				const groupBySelect = groupByContainer.createEl('select');

				// Add "None" option
				const noneOption = groupBySelect.createEl('option', { text: 'None' });
				noneOption.value = 'none';
				const savedGroupBy = tableStore.groupBy;

				// Add columns as options
				tableConfig.columns.forEach((col: any) => {
					if (col.type === 'option') { // Let's only allow grouping by option type for now
						const optionEl = groupBySelect.createEl('option', { text: col.name });
						optionEl.value = col.id;
						if (col.id === savedGroupBy) {
							optionEl.setAttribute('selected', 'true');
						}
					}
				});

				groupBySelect.onchange = () => {
					// Update attributes for static HTML export
					// First, remove the attribute from all options to ensure only one is selected.
					Array.from(groupBySelect.options).forEach(opt => opt.removeAttribute('selected'));
					// Then, add the attribute to the currently selected option.
					const selectedOption = groupBySelect.options[groupBySelect.selectedIndex];
					if (selectedOption) {
						selectedOption.setAttribute('selected', 'true');
					}

					const newGroupBy = groupBySelect.value === 'none' ? null : groupBySelect.value;

					// Save the new state
					tableStore.groupBy = newGroupBy;
					this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));

					if (!newGroupBy) {
						renderTableArea(null);
					} else {
						renderTableArea(newGroupBy);
					}
				};

				// Initial render
				if (savedGroupBy) {
					groupBySelect.value = savedGroupBy;
				}
				renderTableArea(savedGroupBy || null);

				if (isEditable) {
					// 8. Render the "Add New Entry" form
					const form = el.createEl("form");
					form.createEl("h5", { text: "Add New Entry" });

					const inputs: Record<string, HTMLInputElement | HTMLSelectElement | HTMLDivElement> = {};
					const multiSelectValues: Record<string, string[]> = {};

					tableConfig.columns.forEach((col: any) => {
						const inputContainer = form.createDiv({ cls: "form-item" });
						inputContainer.style.display = 'flex';
						inputContainer.style.columnGap = '12px';
						inputContainer.createEl("label", { text: col.name });
						if (col.type === "option" && col.options) {
							let optionsArray: string[] = [];
							let isMultiple = false;
							if (Array.isArray(col.options)) {
								optionsArray = col.options;
							} else if (typeof col.options === 'object' && col.options !== null && Array.isArray(col.options.values)) {
								optionsArray = col.options.values;
								isMultiple = col.options.multiple === true || String(col.options.multiple).toLowerCase() === 'true';
							}

							if (isMultiple) {
								// Create a tag-based multi-select input
								multiSelectValues[col.id] = [];
								const tagContainer = inputContainer.createDiv({ cls: 'adv-data-multi-option-cell' });
								tagContainer.style.minWidth = '200px';
								tagContainer.style.minHeight = '30px';
								tagContainer.style.border = '1px solid var(--background-modifier-border)';
								tagContainer.style.borderRadius = '4px';
								tagContainer.style.padding = '4px';

								const renderFormTags = () => {
									tagContainer.empty();

									// Render existing tags
									multiSelectValues[col.id].forEach(value => {
										const tagEl = tagContainer.createDiv({ cls: 'adv-data-tag' });
										tagEl.setText(value);
										// Add inline styles for static export
										tagEl.style.display = 'flex';
										tagEl.style.alignItems = 'center';
										tagEl.style.backgroundColor = 'var(--background-secondary)';
										tagEl.style.padding = '2px 8px';
										tagEl.style.borderRadius = '12px';
										tagEl.style.fontSize = '0.9em';
										tagEl.style.whiteSpace = 'nowrap';

										const removeBtn = tagEl.createSpan({ cls: 'adv-data-tag-remove' });
										// Add inline styles for static export
										removeBtn.style.marginLeft = '6px';
										removeBtn.style.cursor = 'pointer';
										removeBtn.style.display = 'flex';
										removeBtn.style.alignItems = 'center';
										removeBtn.style.justifyContent = 'center';
										removeBtn.style.width = '16px';
										removeBtn.style.height = '16px';
										removeBtn.style.borderRadius = '50%';
										setIcon(removeBtn, 'x');
										removeBtn.onclick = (e) => {
											e.stopPropagation();
											const index = multiSelectValues[col.id].indexOf(value);
											if (index > -1) {
												multiSelectValues[col.id].splice(index, 1);
											}
											renderFormTags();
										};
									});

									// Render "Add" button
									const addButton = tagContainer.createDiv({ cls: 'adv-data-tag-add' });
									// Add inline styles for static export
									addButton.style.cursor = 'pointer';
									addButton.style.display = 'flex';
									addButton.style.alignItems = 'center';
									addButton.style.justifyContent = 'center';
									addButton.style.width = '22px';
									addButton.style.height = '22px';
									addButton.style.borderRadius = '50%';
									addButton.style.backgroundColor = 'var(--background-secondary)';
									setIcon(addButton, 'plus');
									addButton.onclick = (e) => {
										e.stopPropagation();
										const menu = new Menu();
										const availableOptions = optionsArray.filter(opt => !multiSelectValues[col.id].includes(opt));

										if (availableOptions.length === 0) {
											menu.addItem((item) =>
												item.setTitle("No more options to add").setDisabled(true)
											);
										} else {
											availableOptions.forEach(opt => {
												menu.addItem((item) =>
													item.setTitle(opt).onClick(() => {
														multiSelectValues[col.id].push(opt);
														renderFormTags();
													})
												);
											});
										}
										menu.showAtMouseEvent(e);
									};
								};

								renderFormTags();
								inputs[col.id] = tagContainer;
							} else {
								const select = inputContainer.createEl("select");
								select.style.width = '150px';
								optionsArray.forEach((opt: string) => {
									select.createEl("option", { text: opt, value: opt });
								});
								inputs[col.id] = select;
							}
						} else {
							inputs[col.id] = inputContainer.createEl("input", {
								type: "text",
							});
						}
					});

					const addButton = form.createEl("button", { text: "Add" });
					addButton.type = "submit";

					form.onsubmit = async (e) => {
						e.preventDefault();
						const newEntry: Record<string, string | string[]> = {};
						for (const col of tableConfig.columns) {
							const input = inputs[col.id];
							// Check if this is a multi-select column
							if (col.type === 'option' && col.options &&
								(col.options.multiple === true || String(col.options.multiple).toLowerCase() === 'true')) {
								newEntry[col.id] = multiSelectValues[col.id] || [];
							} else if (input && 'value' in input) {
								newEntry[col.id] = input.value;
							}
						}

						// Add to in-memory data
						tableStore.data.push(newEntry);
						await this.app.vault.adapter.write(dataFilePath, JSON.stringify(tableStore, null, 2));

						// After adding a new entry, re-render the whole table area
						// to ensure the new entry appears in the correct group.
						const currentGroupBy = groupBySelect.value === 'none' ? null : groupBySelect.value;
						renderTableArea(currentGroupBy);

						// Clear the input fields
						for (const col of tableConfig.columns) {
							const input = inputs[col.id];
							// Check if this is a multi-select column
							if (col.type === 'option' && col.options &&
								(col.options.multiple === true || String(col.options.multiple).toLowerCase() === 'true')) {
								multiSelectValues[col.id] = [];
								// Trigger a re-render of the tag container would require storing the render function
								// For now, we'll just clear the container and re-add the add button
								if (input instanceof HTMLDivElement) {
									input.empty();
									const addButton = input.createDiv({ cls: 'adv-data-tag-add' });
									setIcon(addButton, 'plus');
								}
							} else if (input && 'value' in input) {
								input.value = "";
							}
						}
					};
				}

			} catch (e) {
				console.error("Advanced Data Plugin Error:", e);
				// If JSON parsing fails, show an error message in the block
				el.createEl('div', { text: `Error parsing JSON: ${e.message}` });
			}
		});

		// Add some basic styling for the headers
		this.register(
			() => document.getElementById('adv-data-styles')?.remove()
		);
		const style = document.createElement('style');
		style.id = 'adv-data-styles';
		style.innerHTML = `
			.adv-data-table-container { overflow-x: auto; }
			.adv-data-th-content { display: flex; align-items: center; }
			.adv-data-th { text-align: left; }
			.adv-data-select-wrapper select { border: none; }

			/* Rainbow theme specific select padding to not overlap with chevron */
			.adv-data-select-wrapper select.rainbow-theme {
				padding: 4px 8px !important;
			}
			.adv-data-multi-option-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
			.adv-data-tag { display: flex; align-items: center; background-color: var(--background-secondary); padding: 2px 8px; border-radius: 12px; font-size: 0.9em; white-space: nowrap; }
			.adv-data-tag-remove { margin-left: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; }
			.adv-data-tag-remove:hover { background-color: var(--background-modifier-hover); }
			.adv-data-tag-remove .lucide { width: 12px; height: 12px; }
			.adv-data-tag-add { cursor: pointer; display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background-color: var(--background-secondary); }
			.adv-data-tag-add:hover { background-color: var(--background-modifier-hover); }
			.adv-data-tag-add .lucide { width: 16px; height: 16px; }

			/* Ensure table cells have consistent height and no border issues */
			.adv-data-table-container td {
				vertical-align: middle;
				padding: 6px 8px;
				box-sizing: border-box;
				height: 100%;
			}
			
			/* Remove any default margins from cell content */
			.adv-data-table-container td > * {
				margin: 0;
			}
			
			/* Make multi-option cells take full height without adding padding */
			.adv-data-table-container td .adv-data-multi-option-cell {
				min-height: 100%;
			}

		`;
		document.head.appendChild(style);

	}

	onunload() {
		// This is called when the plugin is disabled.
		// Any resources that need to be cleaned up should be handled here.
	}

	async loadSettings() {
		this.settings = Object.assign({}, {}, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
