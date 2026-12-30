import setuptools

VERSION = '3.0.0'
PACKAGE_NAME = "scraper-engine"
AUTHOR = "Tommaso Redaelli"
EMAIL = "tommasoredaelli276@gmail.com"
GITHUB = f"https://github.com/PMG-t/{PACKAGE_NAME}.git"
DESCRIPTION = "Scrape engine bot"

setuptools.setup(
    name=PACKAGE_NAME,
    version=VERSION,
    license='MIT',
    author=AUTHOR,
    author_email=EMAIL,
    description=DESCRIPTION,
    long_description=DESCRIPTION,
    url=GITHUB,
    packages=setuptools.find_packages("src"),
    package_dir={'': 'src'},
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: MIT License",
        "Operating System :: OS Independent",
    ],
    package_data={},
    install_requires=[
        'numpy',
        'pandas',
        'requests',
        'func_timeout',
        'selenium'
    ],
    entry_points=""
)
