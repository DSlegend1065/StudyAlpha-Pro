import os
import zipfile
import shutil

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PUBLIC_DIR = os.path.join(ROOT_DIR, 'public')
DIST_DIR = os.path.join(ROOT_DIR, 'dist')

SOURCE_ZIP_PATH = os.path.join(PUBLIC_DIR, 'studypulse-netlify-deploy.zip')
DIST_ZIP_PATH = os.path.join(PUBLIC_DIR, 'studypulse-dist-ready.zip')
INFINITYFREE_ZIP_PATH = os.path.join(PUBLIC_DIR, 'studypulse-infinityfree-htdocs.zip')

EXCLUDE_DIRS = {'node_modules', '.git', 'dist', '.aistudio', '__pycache__'}

def create_dist_zips():
    if not os.path.exists(DIST_DIR):
        print(f"Dist directory {DIST_DIR} not found. Skipping dist zips.")
        return

    # Ensure .htaccess exists in dist
    htaccess_src = os.path.join(PUBLIC_DIR, '.htaccess')
    htaccess_dist = os.path.join(DIST_DIR, '.htaccess')
    if os.path.exists(htaccess_src):
        with open(htaccess_src, 'r') as sf, open(htaccess_dist, 'w') as df:
            df.write(sf.read())

    # Netlify Dist ZIP (all files in dist/ except zip files)
    print("Creating Dist (Netlify Drop) ZIP package...")
    with zipfile.ZipFile(DIST_ZIP_PATH, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zipf:
        for root, dirs, files in os.walk(DIST_DIR):
            for file in files:
                if file.endswith('.zip'):
                    continue
                file_path = os.path.join(root, file)
                arcname = os.path.relpath(file_path, DIST_DIR)
                zipf.write(file_path, arcname)
    print(f"Dist ZIP created: {os.path.getsize(DIST_ZIP_PATH)} bytes")

    # InfinityFree htdocs ZIP (Flat root structure for direct extraction without folder nesting)
    print("Creating InfinityFree htdocs ZIP package...")
    with zipfile.ZipFile(INFINITYFREE_ZIP_PATH, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zipf:
        for root, dirs, files in os.walk(DIST_DIR):
            for file in files:
                if file.endswith('.zip'):
                    continue
                file_path = os.path.join(root, file)
                arcname = os.path.relpath(file_path, DIST_DIR)
                zipf.write(file_path, arcname)
    print(f"InfinityFree ZIP created: {os.path.getsize(INFINITYFREE_ZIP_PATH)} bytes")

    # Copy zips into dist
    if os.path.exists(DIST_DIR):
        for z in ['studypulse-dist-ready.zip', 'studypulse-infinityfree-htdocs.zip']:
            shutil.copy2(os.path.join(PUBLIC_DIR, z), os.path.join(DIST_DIR, z))

def create_source_zip():
    print("Creating Source ZIP package...")
    with zipfile.ZipFile(SOURCE_ZIP_PATH, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zipf:
        for root, dirs, files in os.walk(ROOT_DIR):
            dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
            for file in files:
                if file.endswith('.zip') or file.endswith('.tar.gz') or file.endswith('.mp4') or '.timestamp-' in file:
                    continue
                file_path = os.path.join(root, file)
                arcname = os.path.relpath(file_path, ROOT_DIR)
                try:
                    zipf.write(file_path, arcname)
                except (FileNotFoundError, OSError):
                    pass
    if os.path.exists(DIST_DIR):
        shutil.copy2(SOURCE_ZIP_PATH, os.path.join(DIST_DIR, 'studypulse-netlify-deploy.zip'))
    print(f"Source ZIP created: {os.path.getsize(SOURCE_ZIP_PATH)} bytes")

    # Clean any loose zips from root dir
    for file in os.listdir(ROOT_DIR):
        if file.endswith('.zip'):
            try:
                os.remove(os.path.join(ROOT_DIR, file))
            except Exception:
                pass

if __name__ == '__main__':
    create_dist_zips()
    create_source_zip()
