const { EventEmitter } = require('events');

// The API currently runs as a single local Express process. Keep live delivery
// process-local and scoped by lab; no polling or external broker is required.
const cboLabEvents = new EventEmitter();
cboLabEvents.setMaxListeners(0);

const emitLabEvent = (labId, event) => {
    cboLabEvents.emit(`lab:${String(labId)}`, event);
};

module.exports = { cboLabEvents, emitLabEvent };
