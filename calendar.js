/* ==========================================================================
   PURDUE STUDENT GOVERNMENT - calendar.js

   Features:
     - Monthly calendar grid
     - Upcoming events agenda
     - Event category filters
     - Click a date to see its events
     - Click an event to open its details
     - Add events to personal Outlook calendars
     - Download events as .ics files
     - West Lafayette time zone
     - Primary source: data/calendar.json
     - Fallback source: /api/events

   Used by calendar.html
   ========================================================================== */

(function () {
    'use strict';

    /* ---------------- SETTINGS ---------------- */

    var DATA_URL = 'data/calendar.json';
    var API_URL = '/api/events';
    var TZ = 'America/Indiana/Indianapolis';

    var events = [];
    var month = new Date();
    month = new Date(month.getFullYear(), month.getMonth(), 1);

    var selected = '';
    var filter = 'All';
    var isDemo = false;

    var $ = function (id) {
        return document.getElementById(id);
    };


    /* ---------------- DATE HELPERS ---------------- */

    var dateFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });

    function dateKey(date) {
        var parts = {};

        dateFormatter.formatToParts(date).forEach(function (part) {
            parts[part.type] = part.value;
        });

        return parts.year + '-' + parts.month + '-' + parts.day;
    }

    function keyToDate(key) {
        var parts = key.split('-');

        return new Date(Date.UTC(
            Number(parts[0]),
            Number(parts[1]) - 1,
            Number(parts[2])
        ));
    }

    function addDays(key, amount) {
        var date = keyToDate(key);

        date.setUTCDate(date.getUTCDate() + amount);

        return date.toISOString().slice(0, 10);
    }

    function formatKey(key, options) {
        return keyToDate(key).toLocaleDateString(
            'en-US',
            Object.assign({
                timeZone: 'UTC'
            }, options || {})
        );
    }

    function formatTime(date) {
        return date.toLocaleTimeString('en-US', {
            timeZone: TZ,
            hour: 'numeric',
            minute: '2-digit'
        }).replace(':00', '');
    }

    function formatFullDate(date) {
        return date.toLocaleDateString('en-US', {
            timeZone: TZ,
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric'
        });
    }

    function isValidDate(date) {
        return date instanceof Date && !isNaN(date.getTime());
    }


    /* ---------------- EVENT NORMALIZATION ---------------- */

    function getCategory(event) {
        var category = String(event.category || '').trim().toLowerCase();

        if (category.includes('senate')) return 'Senate';
        if (category.includes('bod') || category.includes('board')) return 'BOD';
        if (category.includes('supreme court')) return 'Supreme Court';

        if (category.includes('office hours') || category === 'general') {
            return 'Office Hours';
        }

        if (category.includes('committee')) return 'Supreme Court';

        var text = (
            (event.title || event.subject || '') + ' ' +
            (event.categories || []).join(' ')
        ).toLowerCase();

        if (text.includes('senate')) return 'Senate';

        if (
            text.includes('board of directors') ||
            text.includes('bod')
        ) {
            return 'BOD';
        }

        if (text.includes('supreme court')) return 'Supreme Court';
        if (text.includes('office hours')) return 'Office Hours';

        return 'Office Hours';
    }

    function normalizeEvent(event) {
        var title = event.title || event.subject || '';

        var startValue = event.start;
        var endValue = event.end;

        if (!title || !startValue) return null;

        var allDay = Boolean(
            event.allDay ||
            event.isAllDay
        );

        var normalized = {
            id: event.id || '',
            title: title,
            start: startValue,
            end: endValue || null,
            allDay: allDay,
            category: getCategory(event),
            categories: event.categories || [],
            location: event.location || '',
            description: event.description || '',
            webLink: event.webLink || event.url || '',
            cancelled: Boolean(event.cancelled)
        };

        if (!allDay) {
            normalized._start = new Date(startValue);
            normalized._end = endValue ? new Date(endValue) : null;

            if (!isValidDate(normalized._start)) return null;

            if (
                normalized._end &&
                !isValidDate(normalized._end)
            ) {
                normalized._end = null;
            }
        } else {
            // All-day event end dates are exclusive in the JSON feed.
            normalized.start = String(startValue).slice(0, 10);
            normalized.end = endValue ? String(endValue).slice(0, 10) : null;
        }

        normalized._days = getEventDays(normalized);

        return normalized;
    }


    /* ---------------- EVENT DATE RANGES ---------------- */

    function getEventDays(event) {
        var first;
        var last;

        if (event.allDay) {
            first = event.start;
            last = event.end
                ? addDays(event.end, -1)
                : event.start;
        } else {
            first = dateKey(event._start);

            last = event._end
                ? dateKey(new Date(event._end.getTime() - 1))
                : first;
        }

        if (last < first) last = first;

        var days = [];
        var current = first;
        var guard = 0;

        while (current <= last && guard++ < 400) {
            days.push(current);
            current = addDays(current, 1);
        }

        return days;
    }

    function eventDateKey(event) {
        return event.allDay
            ? event.start
            : dateKey(event._start);
    }

    function eventTimeLabel(event) {
        if (event.allDay) {
            var last = event.end
                ? addDays(event.end, -1)
                : event.start;

            if (last <= event.start) return 'All day';

            return 'All day · ' +
                formatKey(event.start, {
                    month: 'short',
                    day: 'numeric'
                }) +
                ' – ' +
                formatKey(last, {
                    month: 'short',
                    day: 'numeric'
                });
        }

        var start = formatTime(event._start);

        if (!event._end) return start;

        var sameDay =
            dateKey(event._start) === dateKey(event._end);

        if (sameDay) {
            return start + ' – ' + formatTime(event._end);
        }

        return start + ' – ' +
            event._end.toLocaleDateString('en-US', {
                timeZone: TZ,
                month: 'short',
                day: 'numeric'
            }) +
            ', ' + formatTime(event._end);
    }


    /* ---------------- FILTERING ---------------- */

    function getVisibleEvents() {
        return events.filter(function (event) {
            return filter === 'All' ||
                event.category === filter;
        });
    }

    function sortEvents(list) {
        return list.slice().sort(function (a, b) {
            if (eventDateKey(a) !== eventDateKey(b)) {
                return eventDateKey(a) < eventDateKey(b) ? -1 : 1;
            }

            if (a.allDay !== b.allDay) {
                return a.allDay ? -1 : 1;
            }

            if (a.allDay) return 0;

            return a._start - b._start;
        });
    }


    /* ---------------- CALENDAR GRID ---------------- */

    function drawGrid() {
        var grid = $('calendar-grid');
        if (!grid) return;

        grid.replaceChildren();

        var year = month.getFullYear();
        var monthIndex = month.getMonth();

        $('month-title').textContent = month.toLocaleDateString(
            'en-US',
            {
                month: 'long',
                year: 'numeric'
            }
        );

        var firstDay = new Date(year, monthIndex, 1);
        var start = new Date(year, monthIndex, 1 - firstDay.getDay());

        var today = dateKey(new Date());
        var visible = getVisibleEvents();

        for (var i = 0; i < 42; i++) {
            var current = new Date(start);
            current.setDate(start.getDate() + i);

            var currentKey = dateKey(current);

            var dayEvents = visible.filter(function (event) {
                return event._days.indexOf(currentKey) !== -1;
            });

            var cell = document.createElement('button');

            cell.type = 'button';
            cell.className = 'day-cell';
            cell.dataset.key = currentKey;

            if (current.getMonth() !== monthIndex) {
                cell.classList.add('outside');
            }

            if (currentKey === today) {
                cell.classList.add('today');
            }

            if (currentKey === selected) {
                cell.classList.add('selected');
            }

            if (dayEvents.length) {
                cell.classList.add('has-events');
            }

            cell.setAttribute(
                'aria-label',
                formatKey(currentKey, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric'
                }) +
                (dayEvents.length
                    ? ', ' + dayEvents.length + ' events'
                    : ', no events')
            );

            var number = document.createElement('span');
            number.className = 'day-number';
            number.textContent = current.getDate();

            cell.appendChild(number);

            if (dayEvents.length) {
                var dots = document.createElement('span');
                dots.className = 'day-dots';
                dots.setAttribute('aria-hidden', 'true');

                dayEvents.slice(0, 5).forEach(function (event) {
                    var dot = document.createElement('i');

                    dot.className =
                        'event-dot ' +
                        event.category.toLowerCase();

                    dots.appendChild(dot);
                });

                cell.appendChild(dots);

                var label = document.createElement('span');
                label.className = 'day-event-label';
                label.textContent = dayEvents[0].title;

                cell.appendChild(label);
            }

            cell.addEventListener('click', function () {
                selected = this.dataset.key;
                render();
            });

            grid.appendChild(cell);
        }
    }


    /* ---------------- UPCOMING AGENDA ---------------- */

    function isPast(event) {
        if (event.allDay) {
            var last = event.end
                ? addDays(event.end, -1)
                : event.start;

            return last < dateKey(new Date());
        }

        return (event._end || event._start).getTime() < Date.now();
    }

    function drawAgenda() {
        var list = $('agenda-list');
        if (!list) return;

        list.replaceChildren();

        var visible = sortEvents(getVisibleEvents());

        var selectedEvents = visible.filter(function (event) {
            return event._days.indexOf(selected) !== -1;
        });

        var upcoming = visible.filter(function (event) {
            return !isPast(event);
        }).slice(0, 7);

        var items = selectedEvents.length
            ? selectedEvents
            : upcoming;

        $('agenda-title').textContent = selectedEvents.length
            ? formatKey(selected, {
                month: 'long',
                day: 'numeric'
            })
            : 'Upcoming events';

        if (!items.length) {
            var empty = document.createElement('div');
            empty.className = 'empty-state';

            empty.textContent = events.length
                ? 'No events found for this category. Try another filter.'
                : 'No events have been posted yet. Check back soon!';

            list.appendChild(empty);
            return;
        }

        items.forEach(function (event) {
            var button = document.createElement('button');

            button.className = 'agenda-item';
            button.type = 'button';

            var eventKey = eventDateKey(event);

            var date = document.createElement('span');
            date.className = 'agenda-date';

            var strong = document.createElement('strong');
            strong.textContent = formatKey(eventKey, {
                day: '2-digit'
            });

            var monthLabel = document.createElement('span');
            monthLabel.textContent = formatKey(eventKey, {
                month: 'short'
            }).toUpperCase();

            date.append(strong, monthLabel);

            var copy = document.createElement('span');
            copy.className = 'agenda-copy';

            var title = document.createElement('strong');
            title.textContent = event.title;

            var meta = document.createElement('span');

            meta.textContent =
                (event.allDay ? 'All day' : eventTimeLabel(event)) +
                ' · ' +
                (event.location || 'Location not provided');

            var category = document.createElement('span');
            category.className = 'category-label';
            category.textContent = event.category;

            copy.append(title, meta, category);
            button.append(date, copy);

            button.addEventListener('click', function () {
                openEvent(event);
            });

            list.appendChild(button);
        });
    }


    /* ---------------- OUTLOOK CALENDAR LINK ---------------- */

    function buildOutlookUrl(event) {
        var startDate;
        var endDate;

        if (event.allDay) {
            startDate = event.start;
            endDate = event.end || addDays(event.start, 1);
        } else {
            startDate = event._start.toISOString();

            endDate = (
                event._end ||
                new Date(event._start.getTime() + 3600000)
            ).toISOString();
        }

        var params = new URLSearchParams();

        params.set('path', '/calendar/action/compose');
        params.set('rru', 'addevent');
        params.set('subject', event.title);
        params.set('startdt', startDate);
        params.set('enddt', endDate);
        params.set('body', event.description || '');
        params.set('location', event.location || '');

        return (
            'https://outlook.office.com/calendar/0/deeplink/compose?' +
            params.toString()
        );
    }


    /* ---------------- EVENT DETAILS DIALOG ---------------- */

    function openEvent(event) {
        $('dialog-category').textContent = event.category;
        $('dialog-title').textContent = event.title;

        if (event.allDay) {
            var last = event.end
                ? addDays(event.end, -1)
                : event.start;

            $('dialog-when').textContent =
                formatKey(event.start, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric'
                }) +
                (last > event.start
                    ? ' – ' + formatKey(last, {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric'
                    })
                    : ' · All day');
        } else {
            $('dialog-when').textContent =
                formatFullDate(event._start) +
                ' · ' + eventTimeLabel(event);
        }

        $('dialog-location').textContent = event.location
            ? 'Location: ' + event.location
            : 'Location not provided';

        $('dialog-description').textContent =
            event.description || 'No additional details.';

        // Generate a personal Outlook calendar link for this event.
        var outlookLink = $('outlook-link');

        if (outlookLink) {
            outlookLink.href = buildOutlookUrl(event);
            outlookLink.target = '_blank';
            outlookLink.rel = 'noopener noreferrer';
            outlookLink.hidden = false;
        }

        var dialog = $('event-dialog');

        if (dialog && typeof dialog.showModal === 'function') {
            if (!dialog.open) {
                dialog.showModal();
            }
        }
    }


    /* ---------------- ADD TO PERSONAL CALENDAR (.ICS) ---------------- */

    function icsStamp(date) {
        return date.toISOString()
            .replace(/[-:]/g, '')
            .replace(/\.\d{3}/, '');
    }

    function icsText(value) {
        return String(value || '')
            .replace(/\\/g, '\\\\')
            .replace(/\n/g, '\\n')
            .replace(/([,;])/g, '\\$1');
    }

    function downloadIcs(event) {
        var lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Purdue Student Government//Website//EN',
            'CALSCALE:GREGORIAN',
            'BEGIN:VEVENT',
            'UID:' + (event.id || Date.now()) +
                '@purdue-student-government',
            'DTSTAMP:' + icsStamp(new Date())
        ];

        if (event.allDay) {
            lines.push(
                'DTSTART;VALUE=DATE:' +
                event.start.replace(/-/g, '')
            );

            lines.push(
                'DTEND;VALUE=DATE:' +
                (event.end || addDays(event.start, 1)).replace(/-/g, '')
            );
        } else {
            lines.push('DTSTART:' + icsStamp(event._start));

            lines.push(
                'DTEND:' +
                icsStamp(
                    event._end ||
                    new Date(event._start.getTime() + 3600000)
                )
            );
        }

        lines.push('SUMMARY:' + icsText(event.title));

        if (event.location) {
            lines.push('LOCATION:' + icsText(event.location));
        }

        if (event.description) {
            lines.push('DESCRIPTION:' + icsText(event.description));
        }

        if (event.webLink) {
            lines.push('URL:' + event.webLink);
        }

        lines.push(
            'END:VEVENT',
            'END:VCALENDAR'
        );

        var blob = new Blob(
            [lines.join('\r\n')],
            { type: 'text/calendar;charset=utf-8' }
        );

        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');

        link.href = url;
        link.download =
            event.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 60) +
            '.ics';

        document.body.appendChild(link);
        link.click();

        setTimeout(function () {
            URL.revokeObjectURL(url);
            link.remove();
        }, 1000);
    }


    /* ---------------- DIALOG CLOSE ---------------- */

    function setupDialog() {
        var dialog = $('event-dialog');
        var close = $('dialog-close');

        if (close && dialog) {
            close.addEventListener('click', function () {
                dialog.close();
            });
        }

        if (dialog) {
            dialog.addEventListener('click', function (event) {
                if (event.target === dialog) {
                    dialog.close();
                }
            });
        }
    }


    /* ---------------- FILTER BUTTONS ---------------- */

    function setupFilters() {
        var filters = $('filters');

        if (!filters) return;

        filters.addEventListener('click', function (event) {
            var button = event.target.closest('[data-filter]');

            if (!button) return;

            filter = button.dataset.filter;

            filters.querySelectorAll('.filter-chip').forEach(function (chip) {
                chip.classList.toggle('active', chip === button);
                chip.setAttribute(
                    'aria-pressed',
                    String(chip === button)
                );
            });

            render();
        });
    }


    /* ---------------- MONTH CONTROLS ---------------- */

    function setupControls() {
        var previous = $('prev-month');
        var next = $('next-month');
        var todayButton = $('today-button');

        if (previous) {
            previous.addEventListener('click', function () {
                month = new Date(
                    month.getFullYear(),
                    month.getMonth() - 1,
                    1
                );

                render();
            });
        }

        if (next) {
            next.addEventListener('click', function () {
                month = new Date(
                    month.getFullYear(),
                    month.getMonth() + 1,
                    1
                );

                render();
            });
        }

        if (todayButton) {
            todayButton.addEventListener('click', function () {
                var today = new Date();

                month = new Date(
                    today.getFullYear(),
                    today.getMonth(),
                    1
                );

                selected = dateKey(today);

                render();
            });
        }
    }


    /* ---------------- STATUS ---------------- */

    function updateStatus(message) {
        var status = $('calendar-status');

        if (status) {
            status.textContent = message;
        }
    }


    /* ---------------- RENDER EVERYTHING ---------------- */

    function render() {
        drawGrid();
        drawAgenda();

        var visible = getVisibleEvents();

        if (isDemo) {
            updateStatus(
                'Preview mode: sample events only; these are not actual PSG meetings.'
            );
        } else {
            updateStatus(
                visible.length + ' event(s) loaded.' +
                (filter !== 'All' ? ' Showing ' + filter + '.' : '')
            );
        }
    }


    /* ---------------- LOAD PRIMARY JSON SOURCE ---------------- */

    async function loadJson() {
        var response = await fetch(
            DATA_URL + '?v=' + Date.now(),
            { cache: 'no-store' }
        );

        if (!response.ok) {
            throw new Error('Calendar JSON unavailable: ' + response.status);
        }

        var data = await response.json();

        if (data.timeZone) {
            TZ = data.timeZone;

            dateFormatter = new Intl.DateTimeFormat('en-US', {
                timeZone: TZ,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            });
        }

        return data.events || [];
    }


    /* ---------------- LOAD API FALLBACK ---------------- */

    async function loadApi() {
        var start = new Date();
        var end = new Date();

        end.setMonth(end.getMonth() + 4);

        var url = API_URL +
            '?start=' + encodeURIComponent(start.toISOString()) +
            '&end=' + encodeURIComponent(end.toISOString());

        var response = await fetch(url, {
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error('Calendar API unavailable: ' + response.status);
        }

        var data = await response.json();

        if (data.mode === 'demo') {
            isDemo = true;
        }

        return data.events || [];
    }


    /* ---------------- INITIALIZE ---------------- */

    async function load() {
        setupControls();
        setupFilters();
        setupDialog();

        selected = dateKey(new Date());

        try {
            var rawEvents;

            try {
                // First choice: automatically synced Outlook JSON.
                rawEvents = await loadJson();
            } catch (jsonError) {
                console.warn(
                    'Could not load data/calendar.json. Trying API fallback.',
                    jsonError
                );

                // Second choice: API event format.
                rawEvents = await loadApi();
            }

            events = rawEvents
                .map(normalizeEvent)
                .filter(Boolean);

            events = sortEvents(events);

            render();

        } catch (error) {
            console.error('Calendar loading failed:', error);

            events = [];

            render();

            updateStatus(
                'Unable to load calendar events. Please try again later.'
            );
        }
    }

    load();

})();