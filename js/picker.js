/* global OCA, t */
// Tag list for the scan dialog and the settings. A select does not work here: with a hundred tags
// the browser list opens over the field, picks the entry under the mouse on release and gets as wide as the longest name
(function() {
	const tr = (text) => t('scantopdf', text)

	function el(tag, props = {}, ...children) {
		const node = document.createElement(tag)
		Object.entries(props).forEach(([key, value]) => {
			if (key === 'class') {
				node.className = value
			} else if (key.startsWith('on')) {
				node.addEventListener(key.slice(2), value)
			} else {
				node[key] = value
			}
		})
		children.forEach((child) => child !== null && node.append(child))
		return node
	}

	/**
	 * @param {Array<{id: string, name: string}>} tags
	 * @param {string} value id of the chosen tag, empty for none
	 * @param {function(string): void} onChange
	 * @return {{node: HTMLElement, value: function(): string}}
	 */
	function tagPicker(tags, value, onChange = () => {}) {
		let chosen = tags.some((item) => item.id === value) ? value : ''
		const name = (id) => tags.find((item) => item.id === id)?.name ?? tr('No tag')
		const field = el('div', { class: 'scantopdf-picker' })
		const current = el('button', { type: 'button', class: 'scantopdf-picker-current', textContent: name(chosen), onclick: () => (panel.hidden ? openPanel() : closePanel()) })
		const search = el('input', { type: 'search', placeholder: tr('Search'), oninput: () => fill() })
		const list = el('div', { class: 'scantopdf-picker-list', role: 'listbox' })
		const panel = el('div', { class: 'scantopdf-picker-panel', hidden: true }, search, list)

		const pick = (id) => {
			chosen = id
			current.textContent = name(id)
			closePanel()
			current.focus()
			onChange(id)
		}
		const fill = () => {
			const query = search.value.trim().toLowerCase()
			const hits = tags.filter((item) => item.name.toLowerCase().includes(query))
			// The exact name first, then names starting with the search, so "oc" finds ocr before Crocodile
			const rank = (item) => {
				const lower = item.name.toLowerCase()
				return lower === query ? 0 : lower.startsWith(query) ? 1 : 2
			}
			const items = [{ id: '', name: tr('No tag') }, ...(query === '' ? hits : hits.sort((x, y) => rank(x) - rank(y)))]
			list.replaceChildren(...items.map((item) => el('button', {
				type: 'button',
				role: 'option',
				ariaSelected: String(item.id === chosen),
				class: item.id === chosen ? 'scantopdf-picked' : '',
				textContent: item.name,
				onclick: () => pick(item.id),
			})))
		}
		const outside = (event) => !field.contains(event.target) && closePanel()
		const openPanel = () => {
			search.value = ''
			fill()
			// Opens upwards when the window has more room above, and never past its edge
			const box = current.getBoundingClientRect()
			const below = window.innerHeight - box.bottom - 16
			const above = box.top - 16
			const upwards = below < 280 && above > below
			panel.classList.toggle('scantopdf-picker-up', upwards)
			list.style.maxHeight = Math.max(100, Math.min(220, (upwards ? above : below) - 60)) + 'px'
			panel.hidden = false
			search.focus()
			document.addEventListener('mousedown', outside, true)
		}
		const closePanel = () => {
			panel.hidden = true
			document.removeEventListener('mousedown', outside, true)
		}

		panel.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') {
				// Closes only the list, not a dialog around it
				event.stopPropagation()
				closePanel()
				current.focus()
			} else if (event.key === 'Enter' && event.target === search) {
				event.preventDefault()
				// The best hit, not "No tag" which is always on top
				const hits = list.querySelectorAll('button')
				;(hits[search.value.trim() === '' ? 0 : 1] ?? hits[0])?.click()
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault()
				const hits = [...list.querySelectorAll('button')]
				const index = hits.indexOf(document.activeElement)
				const next = event.key === 'ArrowDown' ? index + 1 : index - 1
				if (next < 0) {
					search.focus()
				} else if (next < hits.length) {
					hits[next].focus()
				}
			}
		})

		field.append(current, panel)
		return { node: field, value: () => chosen }
	}

	window.OCA = window.OCA ?? {}
	OCA.ScanToPdf = { ...OCA.ScanToPdf, tagPicker }
})()
