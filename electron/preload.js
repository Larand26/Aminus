const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  login: (args) => ipcRenderer.invoke("login", args),
  validateToken: (token) => ipcRenderer.invoke("validate-token", token),
  getProducts: (args) => ipcRenderer.invoke("get-products", args),
  getProductReservations: (args) =>
    ipcRenderer.invoke("get-product-reservations", args),
  getDateReservation: (args) =>
    ipcRenderer.invoke("get-date-reservation", args),
  getProductRegistrations: (args) =>
    ipcRenderer.invoke("get-product-registrations", args),
  getInvoices: (args) => ipcRenderer.invoke("get-invoices", args),
  getOrders: (args) => ipcRenderer.invoke("get-orders", args),
  getOrderItems: (args) => ipcRenderer.invoke("get-order-items", args),
  getClients: (args) => ipcRenderer.invoke("get-clients", args),
  getPhotos: (args) => ipcRenderer.invoke("get-photos", args),
  updatePhoto: (args) => ipcRenderer.invoke("update-photo", args),
  createPhoto: (args) => ipcRenderer.invoke("create-photo", args),
  fetchSupplierPhotos: (args) =>
    ipcRenderer.invoke("fetch-supplier-photos", args),
  deletePhoto: (args) => ipcRenderer.invoke("delete-photo", args),
  calculateFreight: (args) => ipcRenderer.invoke("calculate-freight", args),
  generateCubagePDF: (args) => ipcRenderer.invoke("generate-cubage-pdf", args),
  openFile: (filePath) => ipcRenderer.invoke("open-file", filePath),
  downloadPhoto: (args) => ipcRenderer.invoke("download-photo", args),
  getColors: (args) => ipcRenderer.invoke("get-colors", args),
  createColor: (args) => ipcRenderer.invoke("create-color", args),
  registerProducts: (args) => ipcRenderer.invoke("register-products", args),
  getContacts: (args) => ipcRenderer.invoke("get-contacts", args),
  saveEditedContact: (args) => ipcRenderer.invoke("save-edited-contact", args),
  deleteContact: (args) => ipcRenderer.invoke("delete-contact", args),
  addContact: (args) => ipcRenderer.invoke("add-contact", args),
  startSession: (args) => ipcRenderer.invoke("start-session", args),
  closeSession: (args) => ipcRenderer.invoke("close-session", args),
  sendMessages: (args) => ipcRenderer.invoke("send-messages", args),
  onProgressUpdate: (callback) => {
    const listener = (_event, data) => {
      callback(data);
    };
    ipcRenderer.on("progressUpdate", listener);
    return () => {
      ipcRenderer.removeListener("progressUpdate", listener);
    };
  },
  checkSession: (args) => ipcRenderer.invoke("check-session", args),
});
