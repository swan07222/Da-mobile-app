// expo-file-system's File over a Map of uri to contents. beforeWrite may throw, as a full disk does.
function memoryFile(disk, beforeWrite = () => {}) {
  return class File {
    constructor(uri) {
      this.uri = uri;
    }
    get exists() {
      return disk.has(this.uri);
    }
    get size() {
      return disk.get(this.uri)?.length || 0;
    }
    textSync() {
      return disk.get(this.uri);
    }
    writeSync(value) {
      beforeWrite();
      disk.set(this.uri, value);
    }
    async copy(to) {
      to.writeSync(this.textSync());
    }
    moveSync(to) {
      to.writeSync(this.textSync());
      this.delete();
    }
    delete() {
      disk.delete(this.uri);
    }
  };
}

module.exports = { memoryFile };
